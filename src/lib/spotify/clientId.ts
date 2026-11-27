import { CLIENT_ID_STORAGE_KEY, DEFAULT_SPOTIFY_CLIENT_ID } from './config'

// "Bring your own Client ID": with PKCE there's no client secret, so a
// Client ID isn't secret and a user can paste the one from their own
// Spotify app. Each app has its own 5-user Development Mode allowlist, so
// this lets anyone with Premium use albumshelf without being on the
// deploy's list. See docs/ROADMAP.md.

const CLIENT_ID_PATTERN = /^[0-9a-f]{32}$/

export function normalizeClientId(value: string): string {
  return value.trim().toLowerCase()
}

/** Spotify Client IDs are 32 hex characters. */
export function isValidClientId(value: string): boolean {
  return CLIENT_ID_PATTERN.test(normalizeClientId(value))
}

/** The user's own Client ID, or null. Always null outside the browser (SSG). */
export function getCustomClientId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const stored = localStorage.getItem(CLIENT_ID_STORAGE_KEY)
    return stored && isValidClientId(stored) ? stored : null
  } catch {
    return null
  }
}

/** Read at call time, so a newly saved ID applies without a reload. */
export function getClientId(): string {
  return getCustomClientId() ?? DEFAULT_SPOTIFY_CLIENT_ID
}

/** Saves the user's own ID; null (or the deploy's own ID) forgets it. */
export function setCustomClientId(clientId: string | null): void {
  if (clientId === null || clientId === DEFAULT_SPOTIFY_CLIENT_ID) {
    localStorage.removeItem(CLIENT_ID_STORAGE_KEY)
  } else {
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, normalizeClientId(clientId))
  }
}

/** Short form for the UI, e.g. "3f2a…9c1d". */
export function abbreviateClientId(clientId: string): string {
  return `${clientId.slice(0, 4)}…${clientId.slice(-4)}`
}
