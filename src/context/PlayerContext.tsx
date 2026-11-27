import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from './AuthContext'
import {
  SpotifyApiError,
  fetchDevices,
  fetchPlaybackState,
  getValidAccessToken,
  pauseActiveDevice,
  resumeActiveDevice,
  seekActiveDevice,
  setActiveDeviceVolume,
  skipActiveDevice,
  startAlbumPlayback,
  transferPlayback,
} from '../lib/spotify/client'
import { loadPlaybackSdk } from '../lib/spotify/playbackSdk'
import type { SdkPlaybackState, SdkPlayer, SdkTrack } from '../lib/spotify/playbackSdk'
import type {
  SpotifyAlbum,
  SpotifyDevice,
  SpotifyPlaybackState,
  SpotifyPlaybackTrack,
  SpotifyTrack,
} from '../lib/spotify/types'

export interface NowPlayingTrack {
  id: string
  name: string
  artistName: string
  albumId: string
  albumName: string
  albumImageUrl: string
  durationMs: number
}

/**
 * 'premium' streams full tracks through the Web Playback SDK (Spotify owns
 * the queue); 'preview' plays 30s preview clips through a local <audio>;
 * 'remote' mirrors and controls playback on another Spotify Connect device
 * (phone, desktop app, speaker…) through the Web API.
 */
export type PlaybackMode = 'premium' | 'preview' | 'remote'

/** Where audio is coming out right now. */
export interface PlaybackDevice {
  name: string
  /** Spotify's device type: "Computer", "Smartphone", "Speaker", … */
  type: string
  isThisDevice: boolean
}

/** A Spotify Connect device albumshelf can start an album on. */
export interface PlaybackTarget {
  id: string
  name: string
  /** Spotify's device type: "Computer", "Smartphone", "Speaker", … */
  type: string
}

interface PlayerContextValue {
  nowPlaying: NowPlayingTrack | null
  isPlaying: boolean
  mode: PlaybackMode
  hasPrevious: boolean
  hasNext: boolean
  volume: number
  /** Null for previews (they only ever play here). */
  device: PlaybackDevice | null
  /** False while mirroring a device we can't command (free account, restricted device). */
  canControl: boolean
  /** True while mirroring another device that could be moved to this browser. */
  canPlayHere: boolean
  /** Moves the other device's playback to this browser ("take over"). */
  transferPlaybackHere: () => void
  canPlayTrack: (track: SpotifyTrack) => boolean
  /**
   * Whole tracks can play: the SDK device is ready, or we're mirroring a
   * device we can command. Unlike `mode`, which stays 'preview' until the
   * first play, this is true as soon as Premium playback is available.
   */
  canPlayFullTracks: boolean
  /** True while the Web Playback SDK is still connecting, so canPlayTrack may yet turn true. */
  isPlaybackPending: boolean
  /** Plays `track`, queueing the rest of `tracks` (the album) after it. */
  playAlbumTrack: (album: SpotifyAlbum, tracks: SpotifyTrack[], track: SpotifyTrack) => void
  /**
   * The devices to choose from when a play found several reachable ones and
   * none playing (see DevicePicker); null when there's nothing to choose.
   */
  devicePick: PlaybackTarget[] | null
  /** Starts the pending play on the chosen device. */
  pickDevice: (deviceId: string) => void
  cancelDevicePick: () => void
  togglePlayback: () => void
  playNext: () => void
  playPrevious: () => void
  seek: (positionMs: number) => void
  setVolume: (volume: number) => void
}

export interface PlayerProgress {
  positionMs: number
  durationMs: number
}

const PREVIEW_DURATION_MS = 30_000
// Past this point "previous" restarts the current track instead.
const RESTART_THRESHOLD_SECONDS = 3
const PROGRESS_POLL_MS = 500
// Longest we treat the Web Playback SDK as "still connecting".
const SDK_CONNECT_GRACE_MS = 10_000
// How often to ask Spotify what's playing elsewhere (only while the tab is
// visible), and how long to wait after a remote command before re-checking.
const REMOTE_POLL_MS = 5000
const REMOTE_SETTLE_MS = 500
// Dragging the seek/volume sliders fires a change per step; only the last
// value in each burst is actually sent to the remote device.
const REMOTE_DRAG_DEBOUNCE_MS = 250

interface RemoteSnapshot {
  state: SpotifyPlaybackState
  /** Local clock at fetch time — progress is interpolated from here. */
  fetchedAt: number
}

interface PreviewTrack extends NowPlayingTrack {
  previewUrl: string
}

interface PreviewQueue {
  tracks: PreviewTrack[]
  index: number
}

const PlayerContext = createContext<PlayerContextValue | undefined>(undefined)
// Kept separate so the ticking position only re-renders the progress bar,
// not every track list that reads usePlayer().
const PlayerProgressContext = createContext<PlayerProgress>({ positionMs: 0, durationMs: 0 })

function toPreviewTrack(album: SpotifyAlbum, track: SpotifyTrack): PreviewTrack | null {
  if (!track.preview_url) return null
  return {
    id: track.id,
    name: track.name,
    artistName: track.artists.map((artist) => artist.name).join(', '),
    albumId: album.id,
    albumName: album.name,
    albumImageUrl: album.images[0]?.url ?? '',
    durationMs: track.duration_ms,
    previewUrl: track.preview_url,
  }
}

function fromRemoteTrack(track: SpotifyPlaybackTrack): NowPlayingTrack {
  return {
    id: track.id ?? track.uri,
    name: track.name,
    artistName: track.artists.map((artist) => artist.name).join(', '),
    albumId: track.album.id,
    albumName: track.album.name,
    albumImageUrl: track.album.images[0]?.url ?? '',
    durationMs: track.duration_ms,
  }
}

function remotePosition(snapshot: RemoteSnapshot, now: number): number {
  const { progress_ms, is_playing, item } = snapshot.state
  const elapsed = is_playing ? now - snapshot.fetchedAt : 0
  return Math.min((progress_ms ?? 0) + elapsed, item?.duration_ms ?? Infinity)
}

function fromSdkTrack(track: SdkTrack): NowPlayingTrack {
  return {
    id: track.id ?? track.uri,
    name: track.name,
    artistName: track.artists.map((artist) => artist.name).join(', '),
    albumId: track.album.uri.split(':').pop() ?? '',
    albumName: track.album.name,
    albumImageUrl: track.album.images[0]?.url ?? '',
    durationMs: track.duration_ms,
  }
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  // GET /me stopped returning `product` for Development Mode apps (Feb
  // 2026), so a missing value means "unknown": the SDK gets a try, and its
  // account_error is what tells us the account isn't Premium after all.
  const [sdkAccountError, setSdkAccountError] = useState(false)
  const isPremiumAccount =
    user?.product !== undefined ? user.product === 'premium' : user !== null && !sdkAccountError

  const [mode, setMode] = useState<PlaybackMode>('preview')
  const [volume, setVolumeState] = useState(0.8)
  const volumeRef = useRef(volume)

  // --- Preview playback -------------------------------------------------
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [preview, setPreview] = useState<PreviewQueue | null>(null)
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false)
  const [previewProgress, setPreviewProgress] = useState<PlayerProgress>({
    positionMs: 0,
    durationMs: PREVIEW_DURATION_MS,
  })

  // Created in an effect (not rendered) so it survives route changes and
  // never runs during the SSG render pass.
  useEffect(() => {
    const audio = new Audio()
    audio.preload = 'auto'
    audio.volume = volumeRef.current
    audioRef.current = audio

    function handleTimeUpdate() {
      setPreviewProgress({
        positionMs: audio.currentTime * 1000,
        durationMs: Number.isFinite(audio.duration) ? audio.duration * 1000 : PREVIEW_DURATION_MS,
      })
    }
    function handlePlay() {
      setIsPreviewPlaying(true)
    }
    function handlePause() {
      setIsPreviewPlaying(false)
    }
    function handleEnded() {
      setPreview((current) =>
        current && current.index + 1 < current.tracks.length
          ? { ...current, index: current.index + 1 }
          : current,
      )
    }

    audio.addEventListener('timeupdate', handleTimeUpdate)
    audio.addEventListener('play', handlePlay)
    audio.addEventListener('pause', handlePause)
    audio.addEventListener('ended', handleEnded)
    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate)
      audio.removeEventListener('play', handlePlay)
      audio.removeEventListener('pause', handlePause)
      audio.removeEventListener('ended', handleEnded)
      audio.pause()
      audioRef.current = null
    }
  }, [])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (!preview) {
      audio.pause()
      return
    }
    audio.src = preview.tracks[preview.index].previewUrl
    setPreviewProgress({ positionMs: 0, durationMs: PREVIEW_DURATION_MS })
    audio.play().catch(() => setIsPreviewPlaying(false))
  }, [preview])

  // --- Premium playback (Web Playback SDK) -------------------------------
  const playerRef = useRef<SdkPlayer | null>(null)
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [sdkState, setSdkState] = useState<SdkPlaybackState | null>(null)
  const [premiumPositionMs, setPremiumPositionMs] = useState(0)
  // From the SDK starting to load until it's ready or has failed.
  const [isSdkConnecting, setIsSdkConnecting] = useState(false)

  useEffect(() => {
    if (!isPremiumAccount) return

    setIsSdkConnecting(true)
    let cancelled = false
    let player: SdkPlayer | null = null

    loadPlaybackSdk()
      .then((Spotify) => {
        if (cancelled) return
        player = new Spotify.Player({
          name: 'albumshelf',
          getOAuthToken: (callback) => {
            void getValidAccessToken().then((token) => {
              if (token) callback(token)
            })
          },
          volume: volumeRef.current,
        })

        player.addListener('ready', ({ device_id }) => {
          setDeviceId(device_id)
          setIsSdkConnecting(false)
        })
        player.addListener('not_ready', () => setDeviceId(null))
        player.addListener('player_state_changed', (state) => {
          setSdkState(state)
          setPremiumPositionMs(state?.position ?? 0)
        })
        // Any of these leaves us without a usable device, so playback falls
        // back to previews. authentication_error usually means the stored
        // token predates the streaming scopes — logging in again fixes it.
        // initialization_error is what mobile browsers (no EME) report.
        for (const event of ['initialization_error', 'authentication_error', 'account_error'] as const) {
          player.addListener(event, ({ message }) => {
            console.warn(`[albumshelf] Web Playback SDK ${event}:`, message)
            setDeviceId(null)
            setIsSdkConnecting(false)
            if (event === 'account_error') setSdkAccountError(true)
          })
        }

        playerRef.current = player
        // connect() can resolve false without firing any event (some
        // mobile browsers), and `ready` may simply never come — so pending
        // also ends on a false resolve or after a grace period.
        void player.connect().then((connected) => {
          if (!connected) setIsSdkConnecting(false)
        })
        window.setTimeout(() => {
          if (!cancelled) setIsSdkConnecting(false)
        }, SDK_CONNECT_GRACE_MS)
      })
      .catch((error: unknown) => {
        console.warn('[albumshelf]', error)
        setIsSdkConnecting(false)
      })

    return () => {
      cancelled = true
      setIsSdkConnecting(false)
      player?.disconnect()
      playerRef.current = null
      setDeviceId(null)
      setSdkState(null)
    }
  }, [isPremiumAccount])

  // The SDK only reports position on state changes, so poll while playing
  // to keep the progress bar moving.
  const isSdkPlaying = sdkState !== null && !sdkState.paused
  useEffect(() => {
    if (mode !== 'premium' || !isSdkPlaying) return
    const intervalId = window.setInterval(() => {
      void playerRef.current?.getCurrentState().then((state) => {
        if (state) setPremiumPositionMs(state.position)
      })
    }, PROGRESS_POLL_MS)
    return () => window.clearInterval(intervalId)
  }, [mode, isSdkPlaying])

  // --- Remote playback (Spotify Connect) ---------------------------------
  const [remote, setRemote] = useState<RemoteSnapshot | null>(null)
  const [remoteNow, setRemoteNow] = useState(() => Date.now())
  const remoteDebounceRef = useRef<Partial<Record<'seek' | 'volume', number>>>({})

  // Reachable Connect devices, for when nothing is playing and there's no
  // SDK device: a phone, where the Web Playback SDK can't run, plays by
  // starting the album on the Spotify app open on it (or any other device).
  // /me/player only reports a device once it's playing, so these come from
  // /me/player/devices, fetched in the same poll, only while they matter.
  const [devices, setDevices] = useState<SpotifyDevice[]>([])
  const needsDevicesRef = useRef(true)
  needsDevicesRef.current = deviceId === null
  // Set when Spotify refuses a Connect command with 403: the account isn't
  // Premium, so devices stop being offered as a way to play.
  const [connectForbidden, setConnectForbidden] = useState(false)
  // A play waiting for the user to choose among several devices.
  const [pendingPick, setPendingPick] = useState<{ album: SpotifyAlbum; track: SpotifyTrack } | null>(null)

  const refreshRemote = useCallback(async () => {
    try {
      const state = await fetchPlaybackState()
      setRemote(state ? { state, fetchedAt: Date.now() } : null)
      const isPlayingSomewhere = state?.currently_playing_type === 'track'
      setDevices(needsDevicesRef.current && !isPlayingSomewhere ? await fetchDevices() : [])
    } catch (error) {
      console.warn('[albumshelf] Could not read playback state:', error)
    }
  }, [])

  // Polls only while the tab is visible, and catches up straight away when
  // it becomes visible again (e.g. after switching to the phone and back).
  useEffect(() => {
    if (!user) {
      setRemote(null)
      return
    }
    let timeoutId: number | undefined
    async function poll() {
      if (document.visibilityState === 'visible') await refreshRemote()
      timeoutId = window.setTimeout(poll, REMOTE_POLL_MS)
    }
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') void refreshRemote()
    }
    void poll()
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.clearTimeout(timeoutId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [user, refreshRemote])

  // Which source the UI follows. Local playback wins while it's actually
  // playing; otherwise a track playing on another device takes over the
  // player (our own SDK device showing up in /me/player is just 'premium').
  const sdkTrack = sdkState?.track_window.current_track ?? null
  const isLocalActive = mode === 'premium' ? sdkTrack !== null : preview !== null
  const isLocalPlaying = mode === 'premium' ? isSdkPlaying : isPreviewPlaying
  const remoteState = remote?.state ?? null
  const remoteTrack = remoteState?.currently_playing_type === 'track' ? remoteState.item : null
  const isRemoteElsewhere = remoteTrack !== null && remoteState?.device.id !== deviceId
  const activeMode: PlaybackMode =
    isRemoteElsewhere && (!isLocalActive || (remoteState?.is_playing && !isLocalPlaying))
      ? 'remote'
      : mode
  const isRemotePlaying = activeMode === 'remote' && Boolean(remoteState?.is_playing)

  // Ticks the interpolated remote position between polls.
  useEffect(() => {
    if (!isRemotePlaying) return
    const intervalId = window.setInterval(() => setRemoteNow(Date.now()), PROGRESS_POLL_MS)
    return () => window.clearInterval(intervalId)
  }, [isRemotePlaying])

  // Logging out stops whatever was playing, and another account may well
  // have Premium.
  useEffect(() => {
    if (!user) setPreview(null)
    setConnectForbidden(false)
    setPendingPick(null)
  }, [user])

  const value = useMemo<PlayerContextValue>(() => {
    const isPremiumMode = activeMode === 'premium'
    const isRemoteMode = activeMode === 'remote'
    const remoteDevice = remoteState?.device ?? null
    const canControlRemote = isPremiumAccount && !remoteDevice?.is_restricted
    // Only without an SDK device (this browser plays itself when it can).
    const targets: PlaybackTarget[] = devices
      .filter((d) => d.id !== null && d.id !== deviceId && !d.is_restricted)
      .map((d) => ({ id: d.id as string, name: d.name, type: d.type }))
    const canUseDevices =
      deviceId === null && isPremiumAccount && !connectForbidden && targets.length > 0

    function playOnDevice(targetId: string, album: SpotifyAlbum, track: SpotifyTrack) {
      setPreview(null)
      startAlbumPlayback(targetId, album.uri, track.uri)
        .catch((error: unknown) => {
          // Connect commands need Premium; stop offering devices.
          if (error instanceof SpotifyApiError && error.status === 403) setConnectForbidden(true)
          console.warn('[albumshelf] Could not play on the device:', error)
        })
        // The device then shows up in /me/player and the player follows it.
        .finally(() => window.setTimeout(() => void refreshRemote(), REMOTE_SETTLE_MS))
    }
    const nowPlaying = isRemoteMode
      ? remoteTrack && fromRemoteTrack(remoteTrack)
      : isPremiumMode
        ? sdkTrack && fromSdkTrack(sdkTrack)
        : preview && preview.tracks[preview.index]

    // Fires a command at the remote device, applying its expected effect
    // right away and re-reading the real state shortly after.
    function commandRemote(
      run: () => Promise<void>,
      optimistic?: (state: SpotifyPlaybackState, positionMs: number) => SpotifyPlaybackState,
      debounceKey?: 'seek' | 'volume',
    ) {
      if (!canControlRemote) return
      if (optimistic) {
        setRemote((current) => {
          if (!current) return current
          const now = Date.now()
          return { state: optimistic(current.state, remotePosition(current, now)), fetchedAt: now }
        })
      }
      const send = () =>
        run()
          .catch((error: unknown) => console.warn('[albumshelf] Remote playback command failed:', error))
          .finally(() => window.setTimeout(() => void refreshRemote(), REMOTE_SETTLE_MS))
      if (!debounceKey) {
        void send()
        return
      }
      const timers = remoteDebounceRef.current
      window.clearTimeout(timers[debounceKey])
      timers[debounceKey] = window.setTimeout(() => void send(), REMOTE_DRAG_DEBOUNCE_MS)
    }

    function startPreview(album: SpotifyAlbum, tracks: SpotifyTrack[], track: SpotifyTrack) {
      const queue = tracks
        .map((candidate) => toPreviewTrack(album, candidate))
        .filter((candidate): candidate is PreviewTrack => candidate !== null)
      const index = queue.findIndex((candidate) => candidate.id === track.id)
      if (index === -1) return

      if (isPremiumMode) void playerRef.current?.pause()
      setMode('preview')
      setPreview({ tracks: queue, index })
    }

    function togglePlayback() {
      if (isRemoteMode) {
        const shouldPause = Boolean(remoteState?.is_playing)
        commandRemote(shouldPause ? pauseActiveDevice : resumeActiveDevice, (state, positionMs) => ({
          ...state,
          is_playing: !shouldPause,
          progress_ms: positionMs,
        }))
        return
      }
      if (isPremiumMode) {
        void playerRef.current?.togglePlay()
        return
      }
      const audio = audioRef.current
      if (!audio || !preview) return
      if (audio.paused) audio.play().catch(() => setIsPreviewPlaying(false))
      else audio.pause()
    }

    return {
      nowPlaying,
      isPlaying: isRemoteMode
        ? Boolean(remoteState?.is_playing)
        : isPremiumMode
          ? isSdkPlaying
          : isPreviewPlaying,
      mode: activeMode,
      hasPrevious: nowPlaying !== null,
      // The Web API doesn't expose the remote queue; assume there's more.
      hasNext: isRemoteMode
        ? true
        : isPremiumMode
          ? (sdkState?.track_window.next_tracks.length ?? 0) > 0
          : preview !== null && preview.index + 1 < preview.tracks.length,
      volume: isRemoteMode ? (remoteDevice?.volume_percent ?? 0) / 100 : volume,

      device: isRemoteMode && remoteDevice
        ? { name: remoteDevice.name, type: remoteDevice.type, isThisDevice: false }
        : isPremiumMode && sdkTrack
          ? { name: 'This browser', type: 'Computer', isThisDevice: true }
          : null,
      canControl: isRemoteMode ? canControlRemote : true,
      canPlayHere: isRemoteMode && deviceId !== null,

      transferPlaybackHere: () => {
        const player = playerRef.current
        if (!deviceId || !player) return
        // Must run inside the click handler — unlocks audio on Safari/mobile.
        void player.activateElement()
        setPreview(null)
        setMode('premium')
        transferPlayback(deviceId, true)
          .catch((error: unknown) => console.warn('[albumshelf] Could not move playback here:', error))
          .finally(() => window.setTimeout(() => void refreshRemote(), REMOTE_SETTLE_MS))
      },

      canPlayTrack: (track) =>
        deviceId !== null ||
        track.preview_url !== null ||
        (isRemoteMode && canControlRemote) ||
        canUseDevices,
      canPlayFullTracks: deviceId !== null || (isRemoteMode && canControlRemote) || canUseDevices,
      isPlaybackPending: isSdkConnecting,

      playAlbumTrack: (album, tracks, track) => {
        if (nowPlaying?.id === track.id) {
          togglePlayback()
          return
        }

        // Mirroring another device: keep playing there, like Spotify's own
        // "playing on…" remote. "Play here" moves it to this browser.
        if (isRemoteMode && canControlRemote && remoteDevice?.id) {
          const remoteDeviceId = remoteDevice.id
          startAlbumPlayback(remoteDeviceId, album.uri, track.uri)
            .catch((error: unknown) => console.warn('[albumshelf] Could not play on the remote device:', error))
            .finally(() => window.setTimeout(() => void refreshRemote(), REMOTE_SETTLE_MS))
          return
        }

        // No SDK device (a phone) and nothing playing: start the album on a
        // reachable device, straight away when there's just one, else let
        // the user choose. Ahead of previews: a 30s clip isn't the album.
        if (canUseDevices) {
          if (targets.length === 1) playOnDevice(targets[0].id, album, track)
          else setPendingPick({ album, track })
          return
        }

        const player = playerRef.current
        if (!deviceId || !player) {
          startPreview(album, tracks, track)
          return
        }

        // Must run inside the click handler — unlocks audio on Safari/mobile.
        void player.activateElement()
        setPreview(null)
        setMode('premium')
        startAlbumPlayback(deviceId, album.uri, track.uri).catch((error: unknown) => {
          console.warn('[albumshelf] Could not start full playback, using preview:', error)
          startPreview(album, tracks, track)
        })
      },

      devicePick: pendingPick && targets.length > 0 ? targets : null,
      pickDevice: (targetId) => {
        if (pendingPick) playOnDevice(targetId, pendingPick.album, pendingPick.track)
        setPendingPick(null)
      },
      cancelDevicePick: () => setPendingPick(null),

      togglePlayback,

      playNext: () => {
        if (isRemoteMode) {
          commandRemote(() => skipActiveDevice('next'))
          return
        }
        if (isPremiumMode) {
          void playerRef.current?.nextTrack()
          return
        }
        setPreview((current) =>
          current && current.index + 1 < current.tracks.length
            ? { ...current, index: current.index + 1 }
            : current,
        )
      },

      playPrevious: () => {
        if (isRemoteMode) {
          commandRemote(() => skipActiveDevice('previous'))
          return
        }
        if (isPremiumMode) {
          void playerRef.current?.previousTrack()
          return
        }
        const audio = audioRef.current
        if (!audio || !preview) return
        if (audio.currentTime > RESTART_THRESHOLD_SECONDS || preview.index === 0) {
          audio.currentTime = 0
          return
        }
        setPreview({ ...preview, index: preview.index - 1 })
      },

      seek: (positionMs) => {
        if (isRemoteMode) {
          commandRemote(
            () => seekActiveDevice(positionMs),
            (state) => ({ ...state, progress_ms: positionMs }),
            'seek',
          )
          return
        }
        if (isPremiumMode) {
          void playerRef.current?.seek(positionMs)
          setPremiumPositionMs(positionMs)
          return
        }
        if (audioRef.current) audioRef.current.currentTime = positionMs / 1000
      },

      setVolume: (nextVolume) => {
        if (isRemoteMode) {
          if (!remoteDevice?.supports_volume) return
          commandRemote(
            () => setActiveDeviceVolume(nextVolume * 100),
            (state) => ({ ...state, device: { ...state.device, volume_percent: nextVolume * 100 } }),
            'volume',
          )
          return
        }
        volumeRef.current = nextVolume
        setVolumeState(nextVolume)
        if (audioRef.current) audioRef.current.volume = nextVolume
        void playerRef.current?.setVolume(nextVolume)
      },
    }
  }, [
    activeMode,
    sdkState,
    sdkTrack,
    isSdkPlaying,
    preview,
    isPreviewPlaying,
    deviceId,
    isSdkConnecting,
    volume,
    remoteState,
    remoteTrack,
    isPremiumAccount,
    refreshRemote,
    devices,
    connectForbidden,
    pendingPick,
  ])

  const progress = useMemo<PlayerProgress>(
    () =>
      activeMode === 'remote' && remote
        ? { positionMs: remotePosition(remote, remoteNow), durationMs: remoteTrack?.duration_ms ?? 0 }
        : activeMode === 'premium'
          ? { positionMs: premiumPositionMs, durationMs: sdkState?.duration ?? 0 }
          : previewProgress,
    [activeMode, remote, remoteNow, remoteTrack, premiumPositionMs, sdkState?.duration, previewProgress],
  )

  return (
    <PlayerContext.Provider value={value}>
      <PlayerProgressContext.Provider value={progress}>{children}</PlayerProgressContext.Provider>
    </PlayerContext.Provider>
  )
}

export function usePlayer(): PlayerContextValue {
  const context = useContext(PlayerContext)
  if (!context) {
    throw new Error('usePlayer must be used within a PlayerProvider')
  }
  return context
}

export function usePlayerProgress(): PlayerProgress {
  return useContext(PlayerProgressContext)
}
