import { useRef, useState } from "react";
import styled, { keyframes } from "styled-components";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { usePlayer, usePlayerProgress } from "../context/PlayerContext";
import { Slider } from "../components/Slider";
import { BackButton } from "../components/BackButton";
import { Logo } from "../components/Logo";
import { fetchTracksContains, setTrackSaved } from "../lib/spotify/client";
import { formatDuration } from "../lib/format";
import { useCoverHandoff } from "../hooks/useCoverHandoff";
import {
  AlbumIcon,
  DeviceIcon,
  HeartIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
} from "../components/Player/icons";

// Full-screen player: App hides its own header and the bottom player bar
// on this route, so this page owns the whole main row (see AppLayout).
// Desktop: exactly the main row's height, so the cover's row (Stage) has
// a definite height to fill. Mobile: grows with content and scrolls.
// minmax(0, 1fr), not the implicit auto column: an auto column grows to
// its content's natural width, and the one-line title's is the whole
// sentence — it pushed the column (and the right-aligned cover) off screen.
const Page = styled.div`
  position: relative;
  height: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
  padding: ${({ theme }) => `${theme.space.lg} ${theme.space.xxl} ${theme.space.xl}`};
  overflow: hidden;

  // Sideways phones: too short to stack cover over title and controls, so
  // the cover goes left and the info block (the last child) right.
  @media ${({ theme }) => theme.query.shortLandscape} {
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    column-gap: ${({ theme }) => theme.space.xl};
    padding: ${({ theme }) => `${theme.space.md} ${theme.space.xl}`};

    > header {
      grid-column: 1 / -1;
    }

    > :last-child {
      align-self: center;
    }
  }

  @media ${({ theme }) => theme.query.mobile} {
    height: auto;
    min-height: 100%;
    padding: ${({ theme }) => theme.space.lg};
  }
`;

// 1rem between back and logo, the same as the app header's Brand.
const TopBar = styled.header`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  position: relative;
  z-index: 1;
`;

const LogoLink = styled(Link)`
  display: flex;
`;

// Mobile: like the app header, back goes before the logo.
const TopBarBackButton = styled(BackButton)`
  @media ${({ theme }) => theme.query.mobile} {
    order: -1;
  }
`;

// Big cover on the right — where the reference's record sits, just square
// instead of round. Centered on mobile.
const Stage = styled.div`
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: ${({ theme }) => theme.space.lg} 0;

  // Left column: as wide as the height below the top bar allows (an auto
  // grid column can't take its width from the cover's percentage height).
  @media ${({ theme }) => theme.query.shortLandscape} {
    width: min(45vw, calc(100dvh - 6rem));
    padding: ${({ theme }) => theme.space.md} 0 0;
  }

  @media ${({ theme }) => theme.query.mobile} {
    justify-content: center;
    padding: ${({ theme }) => theme.space.lg} 0;
  }
`;

const coverIn = keyframes`
  from {
    opacity: 0;
    transform: scale(0.94);
  }
`;

// Fills the full height of whatever space is left between the top bar and
// the title block (width follows, square). Carries the same soft glow as the
// focused cover in the coverflow (see Album's CoverButton::before): a
// blurred, scaled-up copy of the art behind it.
const CoverFrame = styled.div`
  position: relative;
  isolation: isolate;
  height: 100%;
  max-width: 100%;
  aspect-ratio: 1 / 1;
  animation: ${coverIn} 0.4s ease-out both;

  // Sized by Stage's width there instead.
  @media ${({ theme }) => theme.query.shortLandscape} {
    width: 100%;
    height: auto;
  }

  &::before {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    background-image: var(--cover-url);
    background-size: cover;
    background-position: center;
    filter: blur(24px);
    transform: scale(1.5);
    opacity: 0.3;
    transition: opacity 0.3s ease-out;
    pointer-events: none;
  }

  // Flying in from the album page (runCoverFlip): no glow until it lands,
  // and no fade/scale-in of its own on top of the Flip.
  &[data-flipping="true"] {
    animation: none;
  }

  &[data-flipping="true"]::before {
    opacity: 0;
    transition: none;
  }

  // Mobile: full width up to 420px, but it gives up height on short
  // screens so the controls stay above the fold. ~26rem is everything
  // else on the page (top bar, title, seek bar, controls, paddings).
  @media ${({ theme }) => theme.query.mobile} {
    height: auto;
    width: min(100%, 420px, max(12rem, calc(100dvh - 26rem)));
    max-width: none;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const Cover = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: ${({ theme }) => theme.radius.md};
`;

// Album (with its icon) above the track title, artist below it — same
// type treatment as the album detail page.
const AlbumLine = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  max-width: 100%;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};

  span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  svg {
    flex-shrink: 0;
  }

  &:hover {
    color: ${({ theme }) => theme.color.text};
  }
`;

// Capped by height too (9vh), so on short desktop windows the title
// doesn't eat the space the cover would fill.
const TrackTitle = styled.h1`
  margin-top: ${({ theme }) => theme.space.sm};
  font-size: clamp(2.25rem, min(6vw, 9vh), 5rem);
  font-weight: 800;
  line-height: 1.05;
  letter-spacing: -0.03em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  // Mobile: wraps, but at most two lines, so a long title can't push the
  // controls below the fold.
  @media ${({ theme }) => theme.query.mobile} {
    font-size: clamp(1.75rem, 8vw, 2.25rem);
    white-space: normal;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }
`;

const ArtistName = styled.p`
  margin-top: ${({ theme }) => theme.space.sm};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.lg};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

// The seek bar under the title.
const Timeline = styled(Slider)`
  margin: ${({ theme }) => theme.space.md} 0;
`;

const BottomRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.lg};

  @media ${({ theme }) => theme.query.mobile} {
    flex-direction: column-reverse;
    align-items: stretch;
  }
`;

const Controls = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};

  // Mobile: spread like a phone player's transport, but no wider than the
  // cover, so on tablets they don't scatter across the screen.
  @media ${({ theme }) => theme.query.mobile} {
    justify-content: space-between;
    width: 100%;
    max-width: 420px;
    align-self: center;
  }
`;

const ControlButton = styled.button<{ $active?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: none;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: transparent;
  color: ${({ theme, $active }) =>
    $active ? theme.color.accent : theme.color.text};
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
`;

// "Playing on <device>" (+ take-over button), next to the time readout.
const DeviceInfo = styled.span<{ $remote: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  min-width: 0;
  color: ${({ theme, $remote }) =>
    $remote ? theme.color.accent : theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};

  span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  svg {
    flex-shrink: 0;
  }
`;

const PreviewBadge = styled.span`
  flex-shrink: 0;
  padding: 1px 6px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: ${({ theme }) => theme.radius.sm};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: 10px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
`;

const PlayHereButton = styled.button`
  flex-shrink: 0;
  padding: 4px 12px;
  white-space: nowrap;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: ${({ theme }) => theme.radius.pill};
  background: transparent;
  color: ${({ theme }) => theme.color.text};
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;

  &:hover {
    background: ${({ theme }) => theme.color.text};
    color: ${({ theme }) => theme.color.background};
  }
`;

const LikeNote = styled.span`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.xs};
`;

const NowPlayingMeta = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  min-width: 0;
  font-size: ${({ theme }) => theme.font.size.md};

  @media ${({ theme }) => theme.query.mobile} {
    justify-content: space-between;
    flex-wrap: wrap;
    row-gap: ${({ theme }) => theme.space.sm};
  }
`;

const Time = styled.span`
  flex-shrink: 0;
  color: ${({ theme }) => theme.color.textMuted};
  font-variant-numeric: tabular-nums;
`;

const EmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.space.md};
  color: ${({ theme }) => theme.color.textMuted};

  a {
    color: ${({ theme }) => theme.color.text};
    text-decoration: underline;
  }
`;

// These two subscribe to the ticking progress on their own, so the rest of
// the page doesn't re-render several times a second.
function TimelineBar() {
  const { seek, canControl } = usePlayer();
  const { positionMs, durationMs } = usePlayerProgress();
  return (
    <Timeline
      min={0}
      max={durationMs || 1}
      step={1000}
      value={Math.min(positionMs, durationMs)}
      onChange={seek}
      disabled={!canControl}
      aria-label="Seek"
      aria-valuetext={`${formatDuration(positionMs)} of ${formatDuration(durationMs)}`}
    />
  );
}

function TimeReadout() {
  const { positionMs, durationMs } = usePlayerProgress();
  return (
    <Time>
      {formatDuration(positionMs)} / {formatDuration(durationMs)}
    </Time>
  );
}

export function NowPlayingPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const {
    nowPlaying,
    isPlaying,
    mode,
    hasPrevious,
    hasNext,
    device,
    canControl,
    canPlayHere,
    transferPlaybackHere,
    togglePlayback,
    playNext,
    playPrevious,
  } = usePlayer();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [likeFailed, setLikeFailed] = useState(false);
  const coverRef = useRef<HTMLImageElement>(null);

  // Flies the cover over from (or back to) this album's detail page.
  useCoverHandoff(
    nowPlaying?.albumId,
    coverRef,
    Boolean(nowPlaying?.albumImageUrl),
  );

  // The SDK falls back to the URI when a track has no id (local files);
  // those can't be liked.
  const trackId =
    nowPlaying && !nowPlaying.id.includes(":") ? nowPlaying.id : null;

  // Same key shape as the album pages' saved-state queries, so a like here
  // shows up there (and vice versa) through the shared cache.
  const savedKey = ["tracksContains", trackId ? [trackId] : []];
  const savedQuery = useQuery({
    queryKey: savedKey,
    queryFn: () => fetchTracksContains([trackId as string]),
    enabled: trackId !== null && isAuthenticated,
    staleTime: 5 * 60 * 1000,
  });
  const isSaved = savedQuery.data?.[0] ?? false;

  const likeMutation = useMutation({
    mutationFn: (saved: boolean) => setTrackSaved(trackId as string, saved),
    // Optimistic: flip the heart immediately, roll back if Spotify refuses.
    onMutate: (saved) => {
      setLikeFailed(false);
      queryClient.setQueryData(savedKey, [saved]);
    },
    onError: (_error, saved) => {
      queryClient.setQueryData(savedKey, [!saved]);
      setLikeFailed(true);
    },
    // Album pages cache saved state per whole track list; refresh those.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["tracksContains"] }),
  });

  function handleBack() {
    // A direct visit/reload has no in-app history to go back to.
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate("/albums");
  }

  if (!isLoading && !isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return (
    <Page>
      <TopBar>
        <LogoLink to="/albums">
          <Logo />
        </LogoLink>
        <TopBarBackButton onClick={handleBack} />
      </TopBar>

      {!nowPlaying ? (
        <EmptyState>
          <p>Nothing is playing right now.</p>
          <Link to="/albums">Pick an album</Link>
        </EmptyState>
      ) : (
        <>
          <Stage>
            {nowPlaying.albumImageUrl && (
              <CoverFrame
                key={nowPlaying.albumImageUrl}
                style={
                  {
                    "--cover-url": `url(${nowPlaying.albumImageUrl})`,
                  } as React.CSSProperties
                }
              >
                <Cover
                  ref={coverRef}
                  src={nowPlaying.albumImageUrl}
                  alt={`${nowPlaying.albumName} cover`}
                />
              </CoverFrame>
            )}
          </Stage>

          <div>
            {nowPlaying.albumId && (
              <AlbumLine to={`/albums/${nowPlaying.albumId}`}>
                <AlbumIcon />
                <span>{nowPlaying.albumName}</span>
              </AlbumLine>
            )}
            <TrackTitle title={nowPlaying.name}>{nowPlaying.name}</TrackTitle>
            <ArtistName>{nowPlaying.artistName}</ArtistName>

            <TimelineBar />

            <BottomRow>
              <Controls>
                <ControlButton
                  type="button"
                  $active={isSaved}
                  disabled={trackId === null || likeMutation.isPending}
                  aria-pressed={isSaved}
                  aria-label={isSaved ? "Remove from Liked Songs" : "Like"}
                  onClick={() => likeMutation.mutate(!isSaved)}
                >
                  <HeartIcon filled={isSaved} />
                </ControlButton>
                <ControlButton
                  type="button"
                  onClick={playPrevious}
                  disabled={!canControl || !hasPrevious}
                  aria-label="Previous track"
                >
                  <PreviousIcon />
                </ControlButton>
                <ControlButton
                  type="button"
                  onClick={togglePlayback}
                  disabled={!canControl}
                  aria-label={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? <PauseIcon /> : <PlayIcon />}
                </ControlButton>
                <ControlButton
                  type="button"
                  onClick={playNext}
                  disabled={!canControl || !hasNext}
                  aria-label="Next track"
                >
                  <NextIcon />
                </ControlButton>
                {likeFailed && (
                  <LikeNote role="status">
                    Log in again to enable likes
                  </LikeNote>
                )}
              </Controls>

              <NowPlayingMeta>
                {mode === "preview" && (
                  <PreviewBadge title="Spotify Premium plays full tracks">
                    Preview
                  </PreviewBadge>
                )}
                {device && (
                  <DeviceInfo $remote={!device.isThisDevice}>
                    <DeviceIcon type={device.type} />
                    <span>
                      {device.isThisDevice
                        ? "Playing here"
                        : `Playing on ${device.name}`}
                    </span>
                  </DeviceInfo>
                )}
                {canPlayHere && (
                  <PlayHereButton type="button" onClick={transferPlaybackHere}>
                    Play here
                  </PlayHereButton>
                )}
                <TimeReadout />
              </NowPlayingMeta>
            </BottomRow>
          </div>
        </>
      )}
    </Page>
  );
}
