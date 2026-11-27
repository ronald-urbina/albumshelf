// Builds src/data/demo-library.json, the albums visitors without a session
// flip through, from scripts/demo-albums.txt. Run by hand
// (npm run demo:build), not on every build: the output is committed.
//
// Auth, from .env.local (never committed) or the environment, either:
//   - SPOTIFY_CLIENT_SECRET (+ VITE_SPOTIFY_CLIENT_ID): Client Credentials,
//     which can read the catalog. The secret stays on this machine; the
//     app itself still has none.
//   - SPOTIFY_ACCESS_TOKEN: any valid token, e.g. the accessToken in
//     albumshelf's localStorage (albumwall:spotify_tokens) while logged in.

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const LIST_PATH = `${root}scripts/demo-albums.txt`
const OUTPUT_PATH = `${root}src/data/demo-library.json`
const API = 'https://api.spotify.com/v1'

async function readEnvFile(path) {
  try {
    const text = await readFile(path, 'utf8')
    return Object.fromEntries(
      text
        .split('\n')
        .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
        .filter(Boolean)
        .map(([, key, value]) => [key, value.replace(/^['"]|['"]$/g, '')]),
    )
  } catch {
    return {}
  }
}

async function getToken(env) {
  if (env.SPOTIFY_ACCESS_TOKEN) return env.SPOTIFY_ACCESS_TOKEN
  const clientId = env.VITE_SPOTIFY_CLIENT_ID
  const secret = env.SPOTIFY_CLIENT_SECRET
  if (!clientId || !secret) {
    throw new Error(
      'Set SPOTIFY_CLIENT_SECRET (with VITE_SPOTIFY_CLIENT_ID) or SPOTIFY_ACCESS_TOKEN in .env.local',
    )
  }
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`,
    },
    body: 'grant_type=client_credentials',
  })
  if (!response.ok) throw new Error(`Token request failed (${response.status}): ${await response.text()}`)
  return (await response.json()).access_token
}

// Waits out 429s (Retry-After) instead of failing the whole run.
async function api(token, path) {
  for (;;) {
    const response = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } })
    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After') ?? 2)
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
      continue
    }
    if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`)
    return response.json()
  }
}

const ID_PATTERN = /(?:album[/:])?([A-Za-z0-9]{22})(?:\?.*)?$/

// Curly quotes and en/em dashes from copied lists don't always match
// Spotify's titles; plain ASCII ones search better.
const tidy = (text) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').trim()

// Loose comparison: case, accents and punctuation aside.
const comparable = (text) =>
  tidy(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')

// Live recordings, tour editions and alternate versions: only picked
// when the list asks for them by name.
const VARIANT = /\b(live|tour|version|remix|redux|instrumental|acoustic|sped up|deluxe|ultimate|expanded|edition)\b/i

// Ranks a search result against the wanted title: an exact name first,
// then the original over editions and variants (a "(Deluxe)" or "Tour
// Live" release shares the title words), then the shortest name.
function matchScore(candidate, wanted) {
  const name = comparable(candidate.name)
  const target = comparable(wanted)
  if (name === target) return 0
  const variant = VARIANT.test(candidate.name) && !VARIANT.test(wanted)
  if (name.startsWith(target)) return variant ? 3 : 1
  if (name.includes(target) || target.includes(name)) return variant ? 4 : 2
  return 5
}

async function searchAlbums(token, query) {
  const result = await api(token, `/search?type=album&limit=10&q=${encodeURIComponent(query)}`)
  return result.albums?.items?.filter(Boolean) ?? []
}

// Tries the exact field search first, then free text (multi-artist
// credits, "Various Artists", censored titles miss the field filters),
// and keeps the best-scoring result. { id, exact } or null.
async function resolveAlbum(token, line) {
  const direct = line.match(ID_PATTERN)
  if (direct && !line.includes(' ')) return { id: direct[1], exact: true }
  const [artist, album] = line.split(/\s+[—–]\s+|\s+-\s+/).map(tidy)
  if (!album) {
    const [first] = await searchAlbums(token, tidy(line))
    return first ? { id: first.id, exact: false } : null
  }
  let candidates = await searchAlbums(token, `album:${album} artist:${artist}`)
  if (!candidates.some((c) => matchScore(c, album) <= 1)) {
    candidates = [
      ...candidates,
      ...(await searchAlbums(token, `${album} ${artist === 'Various Artists' ? '' : artist}`.trim())),
    ]
  }
  if (!candidates.length) return null
  const best = candidates
    .map((candidate, order) => ({ candidate, order, score: matchScore(candidate, album) }))
    .sort((a, b) => a.score - b.score || a.candidate.name.length - b.candidate.name.length || a.order - b.order)[0]
  return { id: best.candidate.id, exact: best.score === 0 }
}


// GET /albums/{id} embeds only the first 50 tracks; the rest come from
// the paged link it gives, like the app's fetchAlbumTracks.
async function allTracks(token, album) {
  const tracks = [...album.tracks.items]
  let next = album.tracks.next
  while (next) {
    const page = await api(token, next.replace(API, ''))
    tracks.push(...page.items)
    next = page.next
  }
  return tracks
}

// Only the fields the UI reads, to keep the bundle small.
function toEntry(album, tracks) {
  const artists = (list) => list.map(({ id, name }) => ({ id, name }))
  return {
    album: {
      id: album.id,
      name: album.name,
      images: album.images,
      artists: artists(album.artists),
      release_date: album.release_date,
      release_date_precision: album.release_date_precision,
      copyrights: album.copyrights,
      total_tracks: album.total_tracks,
      album_type: album.album_type,
      uri: album.uri,
      external_urls: { spotify: album.external_urls.spotify },
    },
    tracks: tracks.map((track) => ({
      id: track.id,
      name: track.name,
      duration_ms: track.duration_ms,
      track_number: track.track_number,
      disc_number: track.disc_number,
      // Nothing plays without a session anyway.
      preview_url: null,
      explicit: track.explicit,
      uri: track.uri,
      artists: artists(track.artists),
    })),
  }
}

const env = { ...(await readEnvFile(`${root}.env`)), ...(await readEnvFile(`${root}.env.local`)), ...process.env }
const token = await getToken(env)
const lines = (await readFile(LIST_PATH, 'utf8'))
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'))

const albums = []
const artists = {}
const missing = []
const review = []
const seen = new Set()
for (const line of lines) {
  const match = await resolveAlbum(token, line)
  const id = match?.id
  if (!id) {
    missing.push(line)
    continue
  }
  if (seen.has(id)) continue
  seen.add(id)
  const album = await api(token, `/albums/${id}`)
  albums.push(toEntry(album, await allTracks(token, album)))
  if (!match.exact) {
    review.push(`#${albums.length} "${line}" → ${album.artists.map((a) => a.name).join(', ')} — ${album.name}`)
  }
  // The main artist's photo, for the album page's avatar.
  const mainArtistId = album.artists[0]?.id
  if (mainArtistId && !artists[mainArtistId]) {
    const { id, name, images } = await api(token, `/artists/${mainArtistId}`)
    artists[id] = { id, name, images }
  }
  console.log(`✓ ${album.artists[0]?.name} — ${album.name}`)
}

await writeFile(
  OUTPUT_PATH,
  `${JSON.stringify({ generatedAt: new Date().toISOString(), albums, artists }, null, 2)}\n`,
)
console.log(`\nWrote ${albums.length} albums to src/data/demo-library.json`)
if (missing.length) console.log(`Not found (use the album's Spotify URL instead):\n  ${missing.join('\n  ')}`)
if (review.length) console.log(`Check these matches (name differs from the list; pin the right one with its URL if wrong):\n  ${review.join('\n  ')}`)
