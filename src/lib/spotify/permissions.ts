// What each scope in config.ts lets albumshelf do, in the user's terms.
// Shown on /connect and /privacy, so both say the same thing; keep it in
// step with SPOTIFY_SCOPES.
export const SPOTIFY_PERMISSIONS = [
  'Read your saved albums',
  'Like and unlike tracks',
  // user-read-private + user-read-email. Spotify stopped returning the plan
  // (product) to Development Mode apps in Feb 2026, so don't promise it.
  'Read your name and profile picture',
  'Play music in this browser (Web Playback SDK)',
  'See and control what’s playing on your other devices',
] as const
