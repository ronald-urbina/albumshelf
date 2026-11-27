// Minimal typings for the Spotify Web Playback SDK — only the parts the
// player uses. https://developer.spotify.com/documentation/web-playback-sdk

export interface SdkTrack {
  id: string | null
  uri: string
  name: string
  duration_ms: number
  artists: { name: string; uri: string }[]
  album: { name: string; uri: string; images: { url: string }[] }
}

export interface SdkPlaybackState {
  paused: boolean
  position: number
  duration: number
  track_window: {
    current_track: SdkTrack | null
    previous_tracks: SdkTrack[]
    next_tracks: SdkTrack[]
  }
}

type SdkErrorEvent =
  | 'initialization_error'
  | 'authentication_error'
  | 'account_error'
  | 'playback_error'

export interface SdkPlayer {
  connect(): Promise<boolean>
  disconnect(): void
  addListener(event: 'ready' | 'not_ready', callback: (data: { device_id: string }) => void): boolean
  addListener(event: 'player_state_changed', callback: (state: SdkPlaybackState | null) => void): boolean
  addListener(event: SdkErrorEvent, callback: (error: { message: string }) => void): boolean
  getCurrentState(): Promise<SdkPlaybackState | null>
  togglePlay(): Promise<void>
  pause(): Promise<void>
  nextTrack(): Promise<void>
  previousTrack(): Promise<void>
  seek(positionMs: number): Promise<void>
  setVolume(volume: number): Promise<void>
  activateElement(): Promise<void>
}

export interface SpotifySdk {
  Player: new (options: {
    name: string
    getOAuthToken: (callback: (token: string) => void) => void
    volume?: number
  }) => SdkPlayer
}

declare global {
  interface Window {
    Spotify?: SpotifySdk
    onSpotifyWebPlaybackSDKReady?: () => void
  }
}

const SDK_URL = 'https://sdk.scdn.co/spotify-player.js'

let sdkPromise: Promise<SpotifySdk> | null = null

// Injects the SDK script once; later callers share the same promise.
export function loadPlaybackSdk(): Promise<SpotifySdk> {
  if (sdkPromise) return sdkPromise

  sdkPromise = new Promise((resolve, reject) => {
    if (window.Spotify) {
      resolve(window.Spotify)
      return
    }

    window.onSpotifyWebPlaybackSDKReady = () => {
      if (window.Spotify) resolve(window.Spotify)
    }

    const script = document.createElement('script')
    script.src = SDK_URL
    script.async = true
    script.onerror = () => {
      sdkPromise = null
      reject(new Error('Failed to load the Spotify Web Playback SDK'))
    }
    document.body.appendChild(script)
  })

  return sdkPromise
}
