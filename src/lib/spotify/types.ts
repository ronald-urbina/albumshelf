export interface SpotifyImage {
  url: string
  height: number | null
  width: number | null
}

export interface SpotifyArtist {
  id: string
  name: string
}

/** GET /artists/{id}. Albums and tracks only embed the simplified artist,
 * without images. */
export interface SpotifyArtistDetails extends SpotifyArtist {
  images: SpotifyImage[]
}

export interface SpotifyCopyright {
  text: string
  type: 'C' | 'P'
}

export interface SpotifyAlbum {
  id: string
  name: string
  images: SpotifyImage[]
  artists: SpotifyArtist[]
  release_date: string
  // How much of release_date is real: "2026", "2026-04" or "2026-04-07".
  release_date_precision?: 'year' | 'month' | 'day'
  // P = sound recording (℗), C = composition (©).
  copyrights?: SpotifyCopyright[]
  total_tracks: number
  album_type: string
  uri: string
  external_urls: {
    spotify: string
  }
}

export interface SpotifyTrack {
  id: string
  name: string
  duration_ms: number
  // Restarts at 1 on every disc; disc_number says which one. Optional only
  // for demo JSON generated before it was kept: missing means disc 1.
  track_number: number
  disc_number?: number
  preview_url: string | null
  explicit: boolean
  uri: string
  artists: SpotifyArtist[]
}

export interface SavedAlbum {
  added_at: string
  album: SpotifyAlbum
}

export interface SavedAlbumsResponse {
  items: SavedAlbum[]
  next: string | null
  total: number
}

export interface AlbumTracksResponse {
  items: SpotifyTrack[]
  next: string | null
}

export interface SpotifyUserProfile {
  id: string
  display_name: string | null
  // 'premium' | 'free' | 'open' — only premium accounts can stream full tracks.
  product?: string
  images: SpotifyImage[]
}

export interface SpotifyTokens {
  accessToken: string
  refreshToken: string
  expiresAt: number
}

export interface SpotifyDevice {
  /** Null for some restricted devices, which can't be targeted by id. */
  id: string | null
  name: string
  /** "Computer", "Smartphone", "Speaker", "TV", … */
  type: string
  is_active: boolean
  /** Restricted devices accept no Web API commands at all. */
  is_restricted: boolean
  volume_percent: number | null
  supports_volume: boolean
}

export interface SpotifyPlaybackTrack {
  id: string | null
  uri: string
  name: string
  duration_ms: number
  artists: SpotifyArtist[]
  album: {
    id: string
    uri: string
    name: string
    images: SpotifyImage[]
  }
}

/** GET /me/player — what's playing on whichever device is active. */
export interface SpotifyPlaybackState {
  device: SpotifyDevice
  is_playing: boolean
  progress_ms: number | null
  currently_playing_type: 'track' | 'episode' | 'ad' | 'unknown'
  /** Only a track when currently_playing_type is "track". */
  item: SpotifyPlaybackTrack | null
}
