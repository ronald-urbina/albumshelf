import { Fragment, useLayoutEffect, useRef } from "react";
import styled, { keyframes } from "styled-components";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { usePlayer } from "../context/PlayerContext";
import { PauseIcon, PlayIcon } from "../components/Player/icons";
import { OpenInSpotifyLink } from "../components/OpenInSpotifyLink";
import { useRegisterHeaderBack } from "../context/HeaderBackContext";
import { useAlbumTransition } from "../context/AlbumTransitionContext";
import {
  captureFlipState,
  captureTextMorph,
  runCoverFlip,
  runTextMorph,
} from "../hooks/useAlbumFlip";
import { useCoverHandoff } from "../hooks/useCoverHandoff";
import { useLibrary } from "../hooks/useLibrary";
import { fetchTracksContains, setTrackSaved } from "../lib/spotify/client";
import type {
  SpotifyAlbum,
  SpotifyImage,
  SpotifyTrack,
} from "../lib/spotify/types";
import {
  formatCopyrights,
  formatDuration,
  formatReleaseDate,
  formatReleaseType,
  formatTotalDuration,
} from "../lib/format";

const StatusMessage = styled.p`
  padding: ${({ theme }) => theme.space.xl};
  color: ${({ theme }) => theme.color.textMuted};
  text-align: center;
`;

// The route runs under the header and player (see App's AppShell) so the
// cover's glow isn't cut off at their edges; this pads by their heights
// (--header-height / --footer-height) to keep the content between them.
// A normal flowing page everywhere, scrolled by App's RouteArea, so the
// wheel works anywhere on it; on desktop the cover column stays put while
// the tracks scroll (see HeroColumn).
const Content = styled.div`
  max-width: 1440px;
  width: 100%;
  margin: 0 auto;
  padding: calc(var(--header-height, 0px) + ${({ theme }) => theme.space.lg})
    ${({ theme }) => theme.space.xl}
    calc(var(--footer-height, 0px) + ${({ theme }) => theme.space.lg});

  // Phones: the cover's glow (HeroFrame::before, scaled 1.5x) reaches past
  // the screen's sides and made RouteArea scroll sideways. clip, not
  // hidden: it trims without becoming a scroll container, so RouteArea
  // still scrolls the page. Here the page is the screen's full width, so
  // the cut is the screen edge anyway. Not on desktop: Content stops at
  // 1440px there, and it would cut the cover flying in from the grid.
  @media ${({ theme }) => theme.query.mobile},
    ${({ theme }) => theme.query.shortLandscape} {
    overflow-x: clip;
  }

  // Sideways phones: the mini player floats over the bottom-right corner
  // and takes no room (--footer-height is 0), so the last track would end
  // up under it; this keeps room for it at the end of the list.
  @media ${({ theme }) => theme.query.shortLandscape} {
    padding-bottom: calc(
      var(--player-overlay-height, 0px) + 2 * ${({ theme }) => theme.space.sm}
    );
  }

  @media ${({ theme }) => theme.query.mobile} {
    padding: ${({ theme }) => theme.space.lg};
    padding-block: calc(
        var(--header-height, 0px) + ${({ theme }) => theme.space.lg}
      )
      calc(var(--footer-height, 0px) + ${({ theme }) => theme.space.lg});
  }
`;

// Cover with the album details under it on the left, track list in its
// own column on the right — collapses to a single stacked column on mobile,
// matching AlbumGrid's own desktop/mobile breakpoint. Columns start at
// the top, so the hero column's sticky box has the whole track list's
// height to stay pinned along.
const TwoColumnLayout = styled.div`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: ${({ theme }) => theme.space.xxl};

  // Sideways phones: the cover alone on the left, pinned, with the details
  // on top of the track list on the right (see HeroColumn).
  @media ${({ theme }) => theme.query.shortLandscape} {
    grid-template-rows: auto 1fr;
    column-gap: ${({ theme }) => theme.space.xl};
    row-gap: ${({ theme }) => theme.space.md};
  }

  @media ${({ theme }) => theme.query.mobile} {
    grid-template-columns: minmax(0, 1fr);
    gap: ${({ theme }) => theme.space.xl};
  }
`;

// Room kept under the cover for the details (type, up to two title lines,
// meta) — the cover takes all the height that's left. The listen actions
// live above the track list, not here.
const HERO_DETAILS_RESERVE = "12.5rem";

// Never scrolls or clips (no overflow here): the cover Flip-animates in
// from the grid, well outside this column's box. Its width *is* the cover
// size, so the details below wrap to the cover's width.
// Desktop: sticky under the header while the tracks scroll. Sized so cover
// plus details always fit between header and player (the height left,
// minus HERO_DETAILS_RESERVE), so pinning it never hides any of it; also
// capped at 45% of the content width (Content's max-width and padding).
const HeroColumn = styled.header`
  position: sticky;
  top: calc(var(--header-height, 0px) + ${({ theme }) => theme.space.lg});
  width: min(
    calc(
      100dvh - var(--header-height, 0px) - var(--footer-height, 0px) - 2 *
        ${({ theme }) => theme.space.lg} - ${HERO_DETAILS_RESERVE}
    ),
    calc((min(100vw, 1440px) - 2 * ${({ theme }) => theme.space.xl}) * 0.45)
  );
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};

  // Sideways phones: the cover fills the height between header and player,
  // so a pinned column (cover + details below it) would hide the details
  // off-screen. Instead the column dissolves (display: contents) and its two
  // children go straight into TwoColumnLayout's grid: the cover pinned on
  // the left (HeroFrame) and the details above the tracks (HeroDetails).
  @media ${({ theme }) => theme.query.shortLandscape} {
    display: contents;
  }

  @media ${({ theme }) => theme.query.mobile} {
    position: static;
    width: auto;
  }
`;

// Flows with the page (App's RouteArea scrolls it). min-width: 0 lets long
// titles ellipsize instead of widening the grid column.
// Type, title and meta under the cover; on sideways phones, above the
// track list instead (see HeroColumn).
const HeroDetails = styled.div`
  @media ${({ theme }) => theme.query.shortLandscape} {
    grid-column: 2;
    grid-row: 1;
    min-width: 0;
  }
`;

const TrackColumn = styled.div`
  min-width: 0;

  @media ${({ theme }) => theme.query.shortLandscape} {
    grid-column: 2;
    grid-row: 2;
  }
`;

// Draws the same soft glow as the coverflow's focused cover (a blurred,
// scaled-up copy of the art behind it). Hidden while data-flipping is set
// (runCoverFlip), and fades in once the cover has landed.
const HeroFrame = styled.div`
  position: relative;
  isolation: isolate;
  width: 100%;

  // Sideways phones: pinned on its own down the whole left column (it spans
  // both grid rows, so it stays put for the full track list), as large as
  // the height between header and player allows. See HeroColumn.
  @media ${({ theme }) => theme.query.shortLandscape} {
    grid-column: 1;
    grid-row: 1 / span 2;
    align-self: start;
    position: sticky;
    top: calc(var(--header-height, 0px) + ${({ theme }) => theme.space.lg});
    width: min(
      40vw,
      calc(
        100dvh - var(--header-height, 0px) - var(--footer-height, 0px) - 2 *
          ${({ theme }) => theme.space.lg}
      )
    );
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

  &[data-flipping="true"]::before {
    opacity: 0;
    transition: none;
  }

  @media ${({ theme }) => theme.query.mobile} {
    max-width: 420px;
    margin: 0 auto;
  }
`;

// The Flip target: a fixed, predictable square box so the animation only
// ever needs to interpolate scale/position, never letterboxing — same
// aspect-ratio + object-fit as the grid's CoverImage it morphs from/to.
// No background: a placeholder fill would show as a box behind the image
// while it's still flying in.
const HeroCover = styled.img`
  display: block;
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  border-radius: ${({ theme }) => theme.radius.md};
`;

// Everything except the cover eases in while the cover is still flying
// over from the grid, instead of popping in all at once.
const fadeInUp = keyframes`
  from {
    opacity: 0;
    transform: translateY(12px);
  }
`;

const FadeIn = styled.div<{ $delay?: number }>`
  min-width: 0;
  animation: ${fadeInUp} 0.35s ease-out both;
  animation-delay: ${({ $delay = 0 }) => $delay}s;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const AlbumType = styled.p`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};
  text-transform: capitalize;
`;

// Clamped to two lines so the details never outgrow HERO_DETAILS_RESERVE.
const Title = styled.h1`
  margin-top: ${({ theme }) => theme.space.sm};
  font-size: clamp(1.75rem, 3vw, 2.5rem);
  font-weight: 800;
  line-height: 1.05;
  letter-spacing: -0.03em;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;

const Meta = styled.p`
  margin-top: ${({ theme }) => theme.space.md};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.md};
`;

// The main artist's photo, before the names, like Spotify. Only once it's
// loaded: it fades in rather than reserving space, so the artist name
// (which morphs over from the grid) is where it would be without it.
const artistFadeIn = keyframes`
  from {
    opacity: 0;
  }
`;

const ArtistAvatar = styled.img`
  display: inline-block;
  width: 24px;
  height: 24px;
  margin-right: ${({ theme }) => theme.space.sm};
  border-radius: 50%;
  object-fit: cover;
  vertical-align: -6px;
  animation: ${artistFadeIn} 0.3s ease-out both;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

// The smallest of Spotify's sizes that's still sharp at 2x (48px).
function avatarImage(images: SpotifyImage[]): SpotifyImage | undefined {
  const sharp = images.filter((image) => (image.width ?? 0) >= 48);
  return (
    sharp.reduce<SpotifyImage | undefined>(
      (best, image) =>
        !best || (image.width ?? 0) < (best.width ?? 0) ? image : best,
      undefined,
    ) ?? images[0]
  );
}

// inline-block so runTextMorph's transform applies (inline boxes ignore it).
const MetaArtist = styled.strong`
  display: inline-block;
  color: ${({ theme }) => theme.color.text};
  font-weight: 700;
`;

// Above the track list, like Spotify's action bar: the round play button
// with Open in Spotify beside it, or Open in Spotify alone (prominent)
// when this browser can't play full tracks.
const AlbumActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.space.lg};
  margin-bottom: ${({ theme }) => theme.space.lg};
`;

// Spotify's big round play button, in the accent: icon only (the label is
// aria-label), and it turns into pause while this album is playing.
const PlayAlbumButton = styled.button`
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 56px;
  height: 56px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: ${({ theme }) => theme.color.accent};
  color: #000000;
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.3);
  cursor: pointer;
  transition:
    transform 0.15s ease,
    background-color 0.15s ease,
    opacity 0.15s ease;

  svg {
    width: 26px;
    height: 26px;
  }

  // A play triangle's visual center sits left of its box: nudge it.
  &[data-playing="false"] svg {
    margin-left: 3px;
  }

  &:hover:not(:disabled) {
    transform: scale(1.04);
    background: ${({ theme }) => theme.color.accentHover};
  }

  &:active:not(:disabled) {
    transform: scale(0.96);
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.color.accent};
    outline-offset: 2px;
  }
`;

// Shown above the (all disabled) track list when this browser can't play
// anything: no Premium, a phone (no Web Playback SDK) and no previews.
const PlaybackHint = styled.p`
  margin-bottom: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  border: 1px solid ${({ theme }) => theme.color.glassBorder};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.glass};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};

  a {
    color: ${({ theme }) => theme.color.text};
    font-weight: 700;
  }
`;

const TrackList = styled.ol`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
`;

// "Disc 1", "Disc 2"… over each disc's tracks, like Spotify, only on
// albums with more than one. The first sits flush with the list's top.
const DiscHeading = styled.h2`
  margin: ${({ theme }) => `${theme.space.lg} 0 ${theme.space.sm}`};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: 700;

  &:first-child {
    margin-top: 0;
  }
`;

interface Disc {
  number: number;
  tracks: SpotifyTrack[];
}

// Runs of tracks by disc_number, in the API's order (disc by disc). A
// missing disc_number (older demo JSON) counts as disc 1.
function groupByDisc(tracks: SpotifyTrack[]): Disc[] {
  const discs: Disc[] = [];
  for (const track of tracks) {
    const number = track.disc_number ?? 1;
    const last = discs.at(-1);
    if (last && last.number === number) last.tracks.push(track);
    else discs.push({ number, tracks: [track] });
  }
  return discs;
}

// One row per track: the texts play it, the check saves it, the duration
// just sits there. Only the current track turns green.
const TrackRow = styled.li`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.lg};
  padding: ${({ theme }) => theme.space.sm} 0;
  font-size: ${({ theme }) => theme.font.size.lg};

  @media ${({ theme }) => theme.query.mobile} {
    gap: ${({ theme }) => theme.space.md};
    font-size: ${({ theme }) => theme.font.size.md};
  }

  // Sideways phones: the desktop size (lg) towered over the compact header
  // and player bar (14px titles, ~13px buttons) on a 340px-tall screen.
  // Their scale instead, and tighter rows so more of the album fits.
  @media ${({ theme }) => theme.query.shortLandscape} {
    gap: ${({ theme }) => theme.space.md};
    padding: ${({ theme }) => theme.space.xs} 0;
    font-size: ${({ theme }) => theme.font.size.md};
  }
`;

// Only as wide as its texts, so clicking the empty space beside a title
// doesn't start playback; shrinks (with ellipsis) when the title is long.
const TrackButton = styled.button`
  flex: 0 1 auto;
  min-width: 0;
  // Pushes the save button and duration to the row's right edge.
  margin-right: auto;
  padding: 0;
  background: transparent;
  border: none;
  color: ${({ theme }) => theme.color.text};
  font-size: inherit;
  text-align: left;
  cursor: pointer;
  transition: color 0.15s ease-out;

  &[data-current="true"] {
    color: ${({ theme }) => theme.color.accent};
  }

  &:disabled {
    cursor: default;
  }
`;

const TrackName = styled.span`
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

// Marks the track that's playing right now, inline before its name.
const PlayingIcon = styled.span`
  display: inline-block;
  margin-right: ${({ theme }) => theme.space.sm};
  vertical-align: -0.1em;

  svg {
    display: block;
    width: 0.9em;
    height: 0.9em;
  }
`;

const TrackArtists = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  margin-top: 2px;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};

  // Matches the player bar's artist line (see TrackRow).
  @media ${({ theme }) => theme.query.shortLandscape} {
    font-size: ${({ theme }) => theme.font.size.xs};
  }

  span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

const ExplicitBadge = styled.abbr`
  flex-shrink: 0;
  padding: 0 4px;
  border-radius: 2px;
  background: ${({ theme }) => theme.color.textMuted};
  color: ${({ theme }) => theme.color.background};
  font-size: 9px;
  font-weight: 700;
  line-height: 15px;
  text-decoration: none;
`;

// Toggles the track in the user's library: a filled green check when it's
// saved, an empty outlined circle when it isn't.
const SaveButton = styled.button`
  display: grid;
  place-items: center;
  flex-shrink: 0;
  padding: 4px;
  border: none;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: transparent;
  cursor: pointer;
  transition: transform 0.15s ease-out;

  &:hover {
    transform: scale(1.1);
  }

  &:hover svg {
    opacity: 1;
  }
`;

const SavedIcon = styled.svg<{ $saved: boolean }>`
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  color: ${({ theme, $saved }) =>
    $saved ? theme.color.accent : theme.color.textMuted};
  opacity: ${({ $saved }) => ($saved ? 1 : 0.5)};
`;

interface SaveTrackButtonProps {
  trackName: string;
  saved: boolean;
  onToggle: () => void;
}

function SaveTrackButton({ trackName, saved, onToggle }: SaveTrackButtonProps) {
  return (
    <SaveButton
      type="button"
      aria-pressed={saved}
      aria-label={
        saved
          ? `Remove ${trackName} from your library`
          : `Save ${trackName} to your library`
      }
      onClick={onToggle}
    >
      <SavedIcon $saved={saved} viewBox="0 0 16 16" aria-hidden="true">
        {saved ? (
          <>
            <circle cx="8" cy="8" r="8" fill="currentColor" />
            <path
              d="M4.5 8.2 7 10.6l4.6-5"
              fill="none"
              stroke="#000"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <circle
            cx="8"
            cy="8"
            r="7.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        )}
      </SavedIcon>
    </SaveButton>
  );
}

// Release date and copyright lines under the last track.
const AlbumCredits = styled.footer`
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: ${({ theme }) => theme.space.lg};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.xs};

  time {
    margin-bottom: 2px;
    font-size: ${({ theme }) => theme.font.size.sm};
  }
`;

const TrackDuration = styled.span`
  flex-shrink: 0;
  min-width: 40px;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};
  text-align: right;

  @media ${({ theme }) => theme.query.shortLandscape} {
    font-size: ${({ theme }) => theme.font.size.xs};
  }
`;

// Keyed by album so going straight from one album to another (the header's
// random pick) starts fresh: the Flip and cover-handoff refs below belong to
// a single album.
export function AlbumDetailPage() {
  const { albumId } = useParams<{ albumId: string }>();
  return <AlbumDetail key={albumId} />;
}

function AlbumDetail() {
  const { isAuthenticated } = useAuth();
  const library = useLibrary();
  const isDemo = library.mode === "demo";
  // The demo has no library to save to: a tap on a like explains that.
  const {
    playAlbumTrack,
    canPlayTrack,
    isPlaybackPending,
    nowPlaying,
    isPlaying,
    canPlayFullTracks,
  } = usePlayer();
  const { albumId } = useParams<{ albumId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { setPendingFlip, takePendingFlip } = useAlbumTransition();

  const navAlbum = (location.state as { album?: SpotifyAlbum } | null)?.album;

  const heroRef = useRef<HTMLImageElement>(null);
  const flewInFromGridRef = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const artistRef = useRef<HTMLElement>(null);

  // Keyed by albumId so returning to a previously-viewed album reuses the
  // cache instead of refetching. navAlbum seeds initialData when arriving
  // from the grid (instant, no loading flash, no network call at all);
  // a direct load/refresh has no initialData, so this fetches for real.
  const canFetch = Boolean(albumId) && (isDemo || isAuthenticated);
  const albumQuery = useQuery({
    queryKey: library.albumKey(albumId as string),
    queryFn: () => library.fetchAlbum(albumId as string),
    enabled: canFetch,
    initialData: navAlbum,
    staleTime: 5 * 60 * 1000,
  });
  const album = albumQuery.data ?? null;

  const tracksQuery = useQuery({
    queryKey: library.tracksKey(albumId as string),
    queryFn: () => library.fetchAlbumTracks(albumId as string),
    enabled: canFetch,
    staleTime: 5 * 60 * 1000,
  });
  const tracks = tracksQuery.data?.items ?? [];
  const discs = groupByDisc(tracks);

  // Just the main artist, for the avatar. Rarely changes, so kept a while.
  const mainArtistId = album?.artists[0]?.id;
  const artistQuery = useQuery({
    queryKey: library.artistKey(mainArtistId as string),
    queryFn: () => library.fetchArtist(mainArtistId as string),
    enabled: canFetch && Boolean(mainArtistId),
    staleTime: 60 * 60 * 1000,
  });
  const artistAvatar = avatarImage(artistQuery.data?.images ?? []);

  // Keyed by the actual track ids (not albumId) so the cache is reused if
  // the same track ever appears in another album's list too.
  const trackIds = tracks.map((track) => track.id);
  const savedQuery = useQuery({
    queryKey: ["tracksContains", trackIds],
    queryFn: () => fetchTracksContains(trackIds),
    enabled: trackIds.length > 0 && isAuthenticated,
    staleTime: 5 * 60 * 1000,
  });
  const savedById = new Map(
    tracks.map((track, index) => [track.id, savedQuery.data?.[index] ?? false]),
  );

  const queryClient = useQueryClient();
  const savedKey = ["tracksContains", trackIds];
  const setSavedInCache = (trackId: string, saved: boolean) =>
    queryClient.setQueryData<boolean[]>(savedKey, (current) =>
      current?.map((value, index) =>
        trackIds[index] === trackId ? saved : value,
      ),
    );
  const saveMutation = useMutation({
    mutationFn: ({ trackId, saved }: { trackId: string; saved: boolean }) =>
      setTrackSaved(trackId, saved),
    // Optimistic: flip the check immediately, roll back if Spotify refuses
    // (e.g. a token from before user-library-modify was granted).
    onMutate: ({ trackId, saved }) => setSavedInCache(trackId, saved),
    onError: (_error, { trackId, saved }) => setSavedInCache(trackId, !saved),
    // Also refreshes the now-playing page's single-track entry.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["tracksContains"] }),
  });

  // Waits for the SDK to settle, so the hint and the green link don't flash
  // while a Premium account is still connecting.
  const cannotPlayHere =
    tracks.length > 0 && !isPlaybackPending && !tracks.some(canPlayTrack);
  // "Play album" only where whole tracks play (the SDK, or a Connect device
  // we can command). Previews are 30s clips, not the album, so without
  // Premium the button opens Spotify instead. While the SDK is still
  // connecting it shows (disabled) rather than flashing the link first.
  const firstPlayable = tracks.find(canPlayTrack);
  const showPlayAlbum = isPlaybackPending || canPlayFullTracks;
  // This album's track in the player, if any: the play button resumes or
  // pauses it rather than restarting the album.
  const currentAlbumTrack = tracks.find((track) => track.id === nowPlaying?.id);
  const isAlbumPlaying = Boolean(currentAlbumTrack) && isPlaying;

  // Runs the forward Flip: the hero image must already be laid out at its
  // final position/size (useLayoutEffect fires synchronously after DOM
  // mutations, before paint) so Flip.from can compute the correct inverse
  // starting transform without a flash of the hero at rest first.
  useLayoutEffect(() => {
    if (!albumId || !navAlbum || !heroRef.current) return;
    const pending = takePendingFlip(albumId, "forward");
    if (!pending) return;
    flewInFromGridRef.current = true;
    // Transform-only (no absolute positioning) so the cover keeps its slot
    // in the column while it flies in — otherwise the title/artist below it
    // would shift up mid-animation and their morphs would land off-target.
    runCoverFlip(pending.flipState, heroRef.current, {
      absolute: false,
      scale: true,
    });
    runTextMorph(pending.titleState, titleRef.current);
    runTextMorph(pending.artistState, artistRef.current);
    // Only ever run once, right after this grid-originated mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Coming back from (or going to) the now-playing page with this album:
  // the cover flies between the two pages.
  useCoverHandoff(
    albumId,
    heroRef,
    Boolean(album?.images[0]),
    () => flewInFromGridRef.current,
  );

  function handleBack() {
    if (albumId && heroRef.current) {
      const flipState = captureFlipState(heroRef.current);
      setPendingFlip({
        albumId,
        direction: "reverse",
        flipState,
        titleState: captureTextMorph(titleRef.current),
        artistState: captureTextMorph(artistRef.current),
      });
    }
    navigate(-1);
  }
  // The header shows the back button, before its logo.
  useRegisterHeaderBack(handleBack);

  // Works without a session too: then it shows the demo library's album.
  if (library.mode === "pending") return <Content />;

  if (!albumId) {
    return <Navigate to="/albums" replace />;
  }

  return (
    <Content>
      {albumQuery.isPending && <StatusMessage>Loading album…</StatusMessage>}
      {albumQuery.isError && (
        <StatusMessage>Could not load this album.</StatusMessage>
      )}
      {album && (
        <TwoColumnLayout>
          <HeroColumn>
            {album.images[0] && (
              <HeroFrame
                style={
                  {
                    "--cover-url": `url(${album.images[0].url})`,
                  } as React.CSSProperties
                }
              >
                <HeroCover
                  ref={heroRef}
                  src={album.images[0].url}
                  alt=""
                  data-flip-id={album.id}
                />
              </HeroFrame>
            )}
            {/* Title and artist morph over from the grid (runTextMorph), so
                they sit outside FadeIn — its own transform/opacity would
                fight the morph. Only the text that has no grid
                counterpart fades in. */}
            <HeroDetails>
              <FadeIn $delay={0.1}>
                <AlbumType>
                  {formatReleaseType(
                    album,
                    tracks.map((track) => track.duration_ms),
                  )}
                </AlbumType>
              </FadeIn>
              <Title ref={titleRef}>{album.name}</Title>
              <Meta>
                {artistAvatar && <ArtistAvatar src={artistAvatar.url} alt="" />}
                <MetaArtist ref={artistRef}>
                  {album.artists.map((artist) => artist.name).join(", ")}
                </MetaArtist>
                <FadeIn as="span" $delay={0.1}>
                  {` • ${album.release_date.slice(0, 4)} • ${album.total_tracks} songs`}
                  {tracks.length > 0 &&
                    `, ${formatTotalDuration(
                      tracks.reduce((sum, track) => sum + track.duration_ms, 0),
                    )}`}
                </FadeIn>
              </Meta>
            </HeroDetails>
          </HeroColumn>

          <TrackColumn>
            <FadeIn $delay={0.2}>
              {tracks.length > 0 && (
                <AlbumActions>
                  {showPlayAlbum && (
                    <PlayAlbumButton
                      type="button"
                      disabled={!firstPlayable}
                      data-playing={isAlbumPlaying ? "true" : "false"}
                      aria-label={isAlbumPlaying ? "Pause album" : "Play album"}
                      title={isAlbumPlaying ? "Pause" : "Play album"}
                      onClick={() => {
                        // Same track again toggles playback (playAlbumTrack).
                        const track = currentAlbumTrack ?? firstPlayable;
                        if (track) playAlbumTrack(album, tracks, track);
                      }}
                    >
                      {isAlbumPlaying ? <PauseIcon /> : <PlayIcon />}
                    </PlayAlbumButton>
                  )}
                  <OpenInSpotifyLink
                    href={album.external_urls.spotify}
                    uri={album.uri}
                    prominent={!showPlayAlbum}
                  />
                </AlbumActions>
              )}
              {cannotPlayHere && (
                <PlaybackHint>
                  {isDemo ? (
                    <>
                      This is a demo library, so albums can&apos;t play here.
                      Open it in Spotify, or{" "}
                      <Link to="/connect">connect your Spotify app</Link> to
                      play your own albums.
                    </>
                  ) : (
                    // On a phone this browser can't play, but a Spotify app
                    // open on it shows up as a device within a few seconds
                    // (PlayerContext polls /me/player/devices), and the play
                    // button appears.
                    <>
                      Playing in the browser needs Spotify Premium on a
                      computer. On a phone, open the Spotify app and come back:
                      albumshelf will play the album there. Or open it in
                      Spotify to listen from start to finish.
                    </>
                  )}
                </PlaybackHint>
              )}
              {discs.map((disc) => (
                <Fragment key={disc.number}>
                  {discs.length > 1 && (
                    <DiscHeading>Disc {disc.number}</DiscHeading>
                  )}
                  <TrackList>
                    {disc.tracks.map((track) => {
                      const isPlayable = canPlayTrack(track);
                      const isCurrent = nowPlaying?.id === track.id;
                      return (
                        <TrackRow key={track.id}>
                          <TrackButton
                            type="button"
                            disabled={!isPlayable}
                            data-current={isCurrent ? "true" : "false"}
                            aria-label={
                              isPlayable
                                ? `Play ${track.name}`
                                : `${track.name} (not playable)`
                            }
                            onClick={() => playAlbumTrack(album, tracks, track)}
                          >
                            <TrackName>
                              {isCurrent && isPlaying && (
                                <PlayingIcon>
                                  <PlayIcon />
                                </PlayingIcon>
                              )}
                              {track.name}
                            </TrackName>
                            <TrackArtists>
                              {track.explicit && (
                                <ExplicitBadge title="Explicit">E</ExplicitBadge>
                              )}
                              <span>
                                {track.artists.map((a) => a.name).join(", ")}
                              </span>
                            </TrackArtists>
                          </TrackButton>
                          {/* Only with a session: in the demo there's no
                              library, so every check would sit empty. */}
                          {savedQuery.data && (
                            <SaveTrackButton
                              trackName={track.name}
                              saved={savedById.get(track.id) ?? false}
                              onToggle={() =>
                                saveMutation.mutate({
                                  trackId: track.id,
                                  saved: !savedById.get(track.id),
                                })
                              }
                            />
                          )}
                          <TrackDuration>
                            {formatDuration(track.duration_ms)}
                          </TrackDuration>
                        </TrackRow>
                      );
                    })}
                  </TrackList>
                </Fragment>
              ))}
              {tracks.length > 0 && (
                <AlbumCredits>
                  <time dateTime={album.release_date}>
                    {formatReleaseDate(
                      album.release_date,
                      album.release_date_precision,
                    )}
                  </time>
                  {formatCopyrights(album.copyrights ?? []).map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </AlbumCredits>
              )}
            </FadeIn>
          </TrackColumn>
        </TwoColumnLayout>
      )}
    </Content>
  );
}
