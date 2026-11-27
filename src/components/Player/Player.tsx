import { useRef } from 'react'
import { Link } from 'react-router-dom'
import styled, { css, keyframes } from 'styled-components'
import { usePlayer, usePlayerProgress } from '../../context/PlayerContext'
import { formatDuration } from '../../lib/format'
import { Slider } from '../Slider'
import { DeviceIcon, NextIcon, PauseIcon, PlayIcon, PreviousIcon, VolumeIcon } from './icons'

// A floating glass bubble at the bottom of App's grid shell. Desktop: one
// line (playback buttons, track details, volume) with the seek bar running
// under all of it. Mobile, kept compact: details with a play/pause button
// on their right, then the seek bar.
const Bar = styled.footer`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas:
    'controls track extras'
    'progress progress progress';
  align-items: center;
  column-gap: ${({ theme }) => theme.space.lg};
  row-gap: ${({ theme }) => theme.space.xs};
  // Wide rather than tall: the device line sits beside the details.
  width: min(960px, calc(100% - 2 * ${({ theme }) => theme.space.md}));
  // 16px all around: the width leaves 16px each side, these top and bottom.
  margin: ${({ theme }) => `${theme.space.md} auto`};
  // 8px (0.5rem) all around, in every layout; the cover's corner radius
  // follows from it (see Cover).
  padding: ${({ theme }) => theme.space.sm};
  border-radius: 1.75rem;
  background: #000000b3;
  border: 1px solid ${({ theme }) => theme.color.glassBorder};
  backdrop-filter: blur(24px);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);

  // Sideways phones: a mini player, just the cover, the track name and
  // play/pause, floating in the bottom-right corner (AppShell positions it
  // out of the grid) so the coverflow keeps the whole height. Everything
  // else hides below; the full player is one tap away (/now-playing).
  @media ${({ theme }) => theme.query.shortLandscape} {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'track';
    // Narrow enough to stay right of the focused album's title, which is
    // centered under a cover sized by the screen's height: clear on an
    // iPhone SE, 13 and Pro Max held sideways.
    width: min(240px, 32vw);
    padding: ${({ theme }) => theme.space.xs};
    border-radius: ${({ theme }) => theme.radius.pill};
  }

  @media ${({ theme }) => theme.query.mobile} {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'track'
      'progress';
    row-gap: ${({ theme }) => theme.space.sm};
    border-radius: 1.5rem;
  }
`

// Desktop only; on phones (and the sideways mini player) play/pause sits
// beside the details instead.
const Controls = styled.div`
  grid-area: controls;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};

  @media ${({ theme }) => theme.query.mobile},
    ${({ theme }) => theme.query.shortLandscape} {
    display: none;
  }
`

const IconButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border: none;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: transparent;
  color: ${({ theme }) => theme.color.text};
  transition:
    background 0.15s ease,
    opacity 0.15s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.color.glass};
  }

  &:disabled {
    opacity: 0.35;
    cursor: default;
  }
`

// The phones' only playback control, in place of the waveform. Smaller in
// the sideways mini player, to match its 40px cover.
const MobilePlayButton = styled(IconButton)`
  display: none;

  @media ${({ theme }) => theme.query.mobile} {
    display: flex;

    svg {
      width: 28px;
      height: 28px;
    }
  }

  @media ${({ theme }) => theme.query.shortLandscape} {
    display: flex;
    width: 40px;
    height: 40px;
  }
`

const TrackCard = styled.div`
  grid-area: track;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};

  @media ${({ theme }) => theme.query.shortLandscape} {
    gap: ${({ theme }) => theme.space.sm};
  }
`

// Cover + title open the full-screen player.
const OpenPlayerLink = styled(Link)`
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  min-width: 0;
  color: inherit;
  border-radius: ${({ theme }) => theme.radius.sm};

  @media ${({ theme }) => theme.query.mobile} {
    grid-template-columns: 52px minmax(0, 1fr);
  }

  @media ${({ theme }) => theme.query.shortLandscape} {
    grid-template-columns: 40px minmax(0, 1fr);
    gap: ${({ theme }) => theme.space.sm};
  }
`

// 1rem corners: the bubble's 1.5rem radius minus its 0.5rem padding, so
// the cover's curve runs parallel to the bubble's.
const Cover = styled.img`
  width: 100%;
  aspect-ratio: 1 / 1;
  border-radius: 1rem;
  object-fit: cover;
  background: ${({ theme }) => theme.color.surfaceHover};

  // The sideways mini player is a pill, so its cover is a circle that
  // follows the pill's rounded end.
  @media ${({ theme }) => theme.query.shortLandscape} {
    border-radius: 50%;
  }
`

const TrackText = styled.div`
  min-width: 0;
`

const TrackName = styled.p`
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media ${({ theme }) => theme.query.mobile} {
    font-weight: 700;
  }
`

// The sideways mini player has no artist line (see ArtistLine), so the
// artist trails the track name on the same line instead, dimmer, after a
// dash, and both share the one ellipsis. Hidden in every other layout,
// where the artist line below already shows it.
const InlineArtist = styled.span`
  display: none;
  font-weight: 400;
  opacity: 0.6;

  @media ${({ theme }) => theme.query.shortLandscape} {
    display: inline;
  }
`

const ArtistLine = styled.p`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.xs};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  // The sideways mini player shows the track name only.
  @media ${({ theme }) => theme.query.shortLandscape} {
    display: none;
  }
`

const PreviewBadge = styled.span`
  flex-shrink: 0;
  padding: 0 5px;
  border: 1px solid ${({ theme }) => theme.color.glassBorder};
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: 0.625rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
`

// Where the audio is coming out, beside the details (not under them, so
// the bar stays one line tall); green like Spotify's own "Playing on…"
// bar when it's another device. Hidden on mobile.
const DeviceLine = styled.span<{ $remote: boolean }>`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  max-width: 180px;
  color: ${({ theme, $remote }) => ($remote ? theme.color.accent : theme.color.textMuted)};
  font-size: 0.6875rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  svg {
    flex-shrink: 0;
  }

  @media ${({ theme }) => theme.query.mobile},
    ${({ theme }) => theme.query.shortLandscape} {
    display: none;
  }
`

const PlayHereButton = styled.button`
  flex-shrink: 0;
  padding: 4px 10px;
  border: 1px solid ${({ theme }) => theme.color.glassBorder};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: transparent;
  color: ${({ theme }) => theme.color.text};
  font-size: 0.6875rem;
  font-weight: 600;
  white-space: nowrap;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: ${({ theme }) => theme.color.text};
  }

  // Desktop only; phones keep the player minimal.
  @media ${({ theme }) => theme.query.mobile},
    ${({ theme }) => theme.query.shortLandscape} {
    display: none;
  }
`

const TrackActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  color: ${({ theme }) => theme.color.textMuted};
`

const bounce = keyframes`
  0%, 100% { transform: scaleY(0.3); }
  50% { transform: scaleY(1); }
`

// Animated "now playing" bars; frozen at rest heights while paused.
const Waveform = styled.span<{ $active: boolean }>`
  display: flex;
  align-items: center;
  gap: 2px;
  height: 14px;

  span {
    width: 2px;
    height: 100%;
    border-radius: 1px;
    background: currentColor;
    transform-origin: center;
    ${({ $active }) =>
      $active &&
      css`
        animation: ${bounce} 0.9s ease-in-out infinite;
      `}
  }

  span:nth-child(1) { transform: scaleY(0.4); animation-delay: -0.2s; }
  span:nth-child(2) { transform: scaleY(0.8); animation-delay: -0.5s; }
  span:nth-child(3) { transform: scaleY(0.55); animation-delay: -0.1s; }
  span:nth-child(4) { transform: scaleY(0.9); animation-delay: -0.7s; }
  span:nth-child(5) { transform: scaleY(0.45); animation-delay: -0.35s; }

  @media (prefers-reduced-motion: reduce) {
    span {
      animation: none;
    }
  }

  @media ${({ theme }) => theme.query.mobile},
    ${({ theme }) => theme.query.shortLandscape} {
    display: none;
  }
`

// The seek bar under everything, elapsed time on its left and time left
// on its right.
const ProgressRow = styled.div`
  grid-area: progress;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};

  // Desktop: inset from the bubble's rounded ends, so the times don't sit
  // against the curve the way the buttons on the line above don't.
  @media ${({ theme }) => theme.query.notMobile} {
    padding-inline: ${({ theme }) => theme.space.md};
  }

  @media ${({ theme }) => theme.query.shortLandscape} {
    display: none;
  }
`

const Time = styled.span`
  min-width: 2.5rem;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.xs};
  font-variant-numeric: tabular-nums;

  &:last-child {
    text-align: right;
  }
`

const Extras = styled.div`
  grid-area: extras;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};

  @media ${({ theme }) => theme.query.mobile},
    ${({ theme }) => theme.query.shortLandscape} {
    display: none;
  }
`

const VolumeSlider = styled(Slider)`
  width: 80px;
`

// Subscribes to the ticking progress on its own so the rest of the bar
// doesn't re-render several times a second.
function ProgressBar() {
  const { seek, canControl } = usePlayer()
  const { positionMs, durationMs } = usePlayerProgress()
  const clampedPosition = Math.min(positionMs, durationMs)
  return (
    <ProgressRow>
      <Time>{formatDuration(clampedPosition)}</Time>
      <Slider
        size="sm"
        min={0}
        max={durationMs || 1}
        step={1000}
        value={clampedPosition}
        onChange={seek}
        disabled={!canControl}
        aria-label="Seek"
        aria-valuetext={`${formatDuration(positionMs)} of ${formatDuration(durationMs)}`}
      />
      <Time aria-hidden="true">−{formatDuration(Math.max(0, durationMs - clampedPosition))}</Time>
    </ProgressRow>
  )
}

export function Player() {
  const {
    nowPlaying,
    isPlaying,
    mode,
    hasPrevious,
    hasNext,
    volume,
    device,
    canControl,
    canPlayHere,
    transferPlaybackHere,
    togglePlayback,
    playNext,
    playPrevious,
    setVolume,
  } = usePlayer()
  const volumeBeforeMuteRef = useRef(volume)

  if (!nowPlaying) return null

  function toggleMute() {
    if (volume > 0) {
      volumeBeforeMuteRef.current = volume
      setVolume(0)
    } else {
      setVolume(volumeBeforeMuteRef.current || 0.8)
    }
  }

  return (
    <Bar aria-label="Player">
      <Controls>
        <IconButton type="button" onClick={playPrevious} disabled={!canControl || !hasPrevious} aria-label="Previous track">
          <PreviousIcon />
        </IconButton>
        <IconButton type="button" onClick={togglePlayback} disabled={!canControl} aria-label={isPlaying ? 'Pause' : 'Play'}>
          {isPlaying ? <PauseIcon /> : <PlayIcon />}
        </IconButton>
        <IconButton type="button" onClick={playNext} disabled={!canControl || !hasNext} aria-label="Next track">
          <NextIcon />
        </IconButton>
      </Controls>

      <TrackCard>
        <OpenPlayerLink to="/now-playing" aria-label={`Open player: ${nowPlaying.name}`}>
          <Cover src={nowPlaying.albumImageUrl} alt="" />
          <TrackText>
            <TrackName>
              {nowPlaying.name}
              <InlineArtist> – {nowPlaying.artistName}</InlineArtist>
            </TrackName>
            <ArtistLine>
              {mode === 'preview' && <PreviewBadge title="Spotify Premium plays full tracks">Preview</PreviewBadge>}
              {nowPlaying.artistName}
            </ArtistLine>
          </TrackText>
        </OpenPlayerLink>
        <TrackActions>
          {device && (
            <DeviceLine $remote={!device.isThisDevice}>
              <DeviceIcon type={device.type} />
              {device.isThisDevice ? 'Playing here' : `Playing on ${device.name}`}
            </DeviceLine>
          )}
          {canPlayHere && (
            <PlayHereButton type="button" onClick={transferPlaybackHere} title="Move playback to this browser">
              Play here
            </PlayHereButton>
          )}
          <Waveform $active={isPlaying} aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </Waveform>
          <MobilePlayButton type="button" onClick={togglePlayback} disabled={!canControl} aria-label={isPlaying ? 'Pause' : 'Play'}>
            {isPlaying ? <PauseIcon /> : <PlayIcon />}
          </MobilePlayButton>
        </TrackActions>
      </TrackCard>

      <Extras>
        <IconButton type="button" onClick={toggleMute} disabled={!canControl} aria-label={volume > 0 ? 'Mute' : 'Unmute'}>
          <VolumeIcon muted={volume === 0} />
        </IconButton>
        <VolumeSlider
          size="sm"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={setVolume}
          disabled={!canControl}
          aria-label="Volume"
        />
      </Extras>

      <ProgressBar />
    </Bar>
  )
}
