import type {
  AlbumTracksResponse,
  SavedAlbumsResponse,
  SpotifyAlbum,
  SpotifyArtistDetails,
  SpotifyTrack,
} from "../spotify/types";

// The demo library: albums bundled as JSON (written by
// scripts/build-demo-library.mjs), served through the same shapes as the
// Web API, so the pages run on it unchanged when nobody is logged in.
// Pure data, no React.

interface DemoEntry {
  album: SpotifyAlbum;
  tracks: SpotifyTrack[];
}

interface DemoLibraryFile {
  generatedAt: string | null;
  albums: DemoEntry[];
  /** Each album's main artist, by id (for the album page's avatar). */
  artists?: Record<string, SpotifyArtistDetails>;
}

// Imported on first use, so pages with a session never download it.
let filePromise: Promise<DemoLibraryFile> | null = null;
function loadFile(): Promise<DemoLibraryFile> {
  filePromise ??= import("../../data/demo-library.json").then(
    (module) => module.default as unknown as DemoLibraryFile,
  );
  return filePromise;
}

async function loadEntries(): Promise<DemoEntry[]> {
  return (await loadFile()).albums;
}

// A top list has no "when you saved it". Synthetic added_at values, one
// minute apart going back from a fixed date, keep the list's own order
// under the coverflow's newest-first sort (sortNewestFirst).
const SYNTHETIC_ADDED_AT_BASE = Date.UTC(2026, 0, 1);
const SYNTHETIC_ADDED_AT_STEP_MS = 60_000;

export async function fetchDemoSavedAlbums(
  limit = 50,
  offset = 0,
): Promise<SavedAlbumsResponse> {
  const entries = await loadEntries();
  const nextOffset = offset + limit;
  return {
    items: entries.slice(offset, nextOffset).map((entry, index) => ({
      added_at: new Date(
        SYNTHETIC_ADDED_AT_BASE - (offset + index) * SYNTHETIC_ADDED_AT_STEP_MS,
      ).toISOString(),
      album: entry.album,
    })),
    total: entries.length,
    // Same form as Spotify's, since the coverflow reads the next offset
    // from this link.
    next:
      nextOffset < entries.length
        ? `https://api.spotify.com/v1/me/albums?offset=${nextOffset}&limit=${limit}`
        : null,
  };
}

async function findEntry(albumId: string): Promise<DemoEntry> {
  const entry = (await loadEntries()).find(
    (candidate) => candidate.album.id === albumId,
  );
  if (!entry) throw new Error(`Album ${albumId} isn't in the demo library`);
  return entry;
}

export async function fetchDemoAlbum(albumId: string): Promise<SpotifyAlbum> {
  return (await findEntry(albumId)).album;
}

// No photo rather than an error when the JSON predates artists (or lacks
// one): the avatar is optional, and an error would only be retried.
export async function fetchDemoArtist(
  artistId: string,
): Promise<SpotifyArtistDetails> {
  return (
    (await loadFile()).artists?.[artistId] ?? { id: artistId, name: "", images: [] }
  );
}

export async function fetchDemoAlbumTracks(
  albumId: string,
): Promise<AlbumTracksResponse> {
  return { items: (await findEntry(albumId)).tracks, next: null };
}
