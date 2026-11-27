// The deploy's own app. Users can bring their own instead (see
// clientId.ts); empty when a fork is deployed without one, and then that's
// the only way in.
export const DEFAULT_SPOTIFY_CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID ?? ''

// `||`, not `??`: .env.production sets it empty so a production build
// uses the page's own origin (any Firebase domain or a custom one), even
// when .env.local, which vite build also loads, points at 127.0.0.1.
export const SPOTIFY_REDIRECT_URI =
  import.meta.env.VITE_SPOTIFY_REDIRECT_URI ||
  (typeof window !== 'undefined' ? `${window.location.origin}/callback` : '')

// streaming + user-read-email are required by the Web Playback SDK; the
// playback-state scopes let us start an album on the in-browser device.
export const SPOTIFY_SCOPES = [
  'user-library-read',
  // Like/unlike the playing track (PUT/DELETE /me/library).
  'user-library-modify',
  'user-read-private',
  'user-read-email',
  'streaming',
  'user-read-playback-state',
  'user-modify-playback-state',
].join(' ')

export const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize'
export const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token'
export const SPOTIFY_API_BASE_URL = 'https://api.spotify.com/v1'

export const TOKEN_STORAGE_KEY = 'albumwall:spotify_tokens'
export const CODE_VERIFIER_STORAGE_KEY = 'albumwall:pkce_code_verifier'
// localStorage: a user's own Client ID, once a login with it has worked.
export const CLIENT_ID_STORAGE_KEY = 'albumwall:spotify_client_id'
// sessionStorage, next to the code verifier: the Client ID a login was
// started with, which the code exchange has to repeat.
export const PENDING_CLIENT_ID_STORAGE_KEY = 'albumwall:pending_client_id'
// Session storage: the album each coverflow was left on (LibraryCoverflow).
export const COVERFLOW_POSITION_STORAGE_KEY = 'albumwall:coverflow_position'
