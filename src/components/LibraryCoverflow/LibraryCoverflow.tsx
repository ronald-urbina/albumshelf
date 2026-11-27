import { useEffect, useMemo, useRef } from "react";
import styled from "styled-components";
import { Link, useNavigate } from "react-router-dom";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import { AlbumGrid } from "../AlbumGrid";
import type { AlbumGridHandle } from "../AlbumGrid";
import { SiteCredits } from "../SiteCredits";
import {
  matchesAlbumTypeFilter,
  useAlbumTypeFilter,
} from "../AlbumTypeFilter";
import { useAuth } from "../../context/AuthContext";
import { useAlbumTransition } from "../../context/AlbumTransitionContext";
import { useRegisterCoverflowOpener } from "../../context/CoverflowOpenerContext";
import {
  captureFlipState,
  captureTextMorph,
  snapGridItemFlat,
} from "../../hooks/useAlbumFlip";
import { useLibrary } from "../../hooks/useLibrary";
import { COVERFLOW_POSITION_STORAGE_KEY } from "../../lib/spotify/config";
import { PERSISTED_QUERY_MAX_AGE } from "../../lib/queryPersistence";
import { sortNewestFirst } from "../../lib/timeline";
import type {
  SavedAlbum,
  SavedAlbumsResponse,
  SpotifyAlbum,
} from "../../lib/spotify/types";

const PAGE_SIZE = 50;

// The album last centered in each coverflow (library mode + type filter),
// so coming back starts on it instead of the first album. That matters for
// the browser's own back (button, iOS swipe), which skips the header's
// back button and its reverse Flip, so nothing else puts the row back.
// An album id, not a scroll offset: offsets change with the screen, the
// layout (portrait or sideways) and the pages loaded so far, while an id
// lands on the right cover every time.
// Kept in memory and mirrored to session storage. Memory covers in-page
// back navigation. Storage covers a reload in between: Chrome discards
// background tabs to save memory and iOS kills home-screen apps, and Back
// after that reload would otherwise start from the top. Session storage
// lasts as long as the tab, and is listed on /privacy.
const lastCenteredAlbum = new Map<string, string>();

function readStoredPositions(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const parsed: unknown = JSON.parse(
      sessionStorage.getItem(COVERFLOW_POSITION_STORAGE_KEY) ?? "{}",
    );
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function getLastCenteredAlbum(key: string): string | undefined {
  return lastCenteredAlbum.get(key) ?? readStoredPositions()[key];
}

function setLastCenteredAlbum(key: string, albumId: string) {
  if (lastCenteredAlbum.get(key) === albumId) return;
  lastCenteredAlbum.set(key, albumId);
  try {
    sessionStorage.setItem(
      COVERFLOW_POSITION_STORAGE_KEY,
      JSON.stringify({ ...readStoredPositions(), [key]: albumId }),
    );
  } catch {
    // Storage blocked or full: memory still covers in-page navigation.
  }
}

// The coverflow runs under the header (see App's AppShell), so messages
// start below it. Where it doesn't (the home, below its intro), the
// container sets --header-height to 0.
const StatusMessage = styled.p`
  padding: ${({ theme }) => theme.space.xl};
  padding-top: calc(var(--header-height, 0px) + ${({ theme }) => theme.space.xl});
  color: ${({ theme }) => theme.color.textMuted};
  text-align: center;
`;

// Under the last album on mobile (AlbumGrid's endCard): the credits and
// Spotify notices that sit along the bottom on desktop, and, in the demo,
// one more invitation for whoever flipped through the whole wall.
const EndCard = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  padding-bottom: ${({ theme }) => theme.space.xs};
`;

const EndConnectLink = styled(Link)`
  display: inline-flex;
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.accent};
  color: #000000;
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: 700;
  text-decoration: none;
`;

/**
 * The coverflow over whichever library is active (useLibrary): the user's
 * saved albums, or the bundled demo when nobody is logged in. Used by
 * /albums and the home. Renders the row and its status messages; the
 * parent provides a size container (see AlbumGrid's --album-size).
 */
export function LibraryCoverflow() {
  const { isAuthenticated } = useAuth();
  const library = useLibrary();
  const isDemo = library.mode === "demo";
  const navigate = useNavigate();
  const { setPendingFlip } = useAlbumTransition();
  const gridRef = useRef<AlbumGridHandle>(null);

  // Cached under a single key, so returning to /albums after visiting a
  // detail page reuses the already-fetched pages instead of refetching.
  const {
    data,
    status: queryStatus,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: library.savedAlbumsKey,
    queryFn: ({ pageParam }) => library.fetchSavedAlbums(PAGE_SIZE, pageParam),
    initialPageParam: 0,
    // Read the offset from Spotify's own `next` link rather than assuming
    // every page came back full-size — a short page would otherwise make
    // the computed offset skip albums.
    getNextPageParam: (lastPage) => {
      if (!lastPage.next) return undefined;
      const offset = new URL(lastPage.next).searchParams.get("offset");
      return offset === null ? undefined : Number(offset);
    },
    // A real library waits for the account check; the demo is local.
    enabled: isDemo || isAuthenticated,
    staleTime: 5 * 60 * 1000,
    // Persisted to IndexedDB (see App), so it must outlive the persist
    // maxAge in memory too, even while the detail page is open. Left at
    // TanStack's server default (Infinity, no timer) during the SSG render,
    // where a 7-day GC timer would keep the build process alive.
    gcTime:
      typeof window === "undefined" ? Infinity : PERSISTED_QUERY_MAX_AGE,
  });

  // Albums saved or removed in Spotify itself (its app, another device)
  // show up when coming back here, not after staleTime runs out. Refetching
  // the list means every loaded page, so first a one-album request
  // (limit=1) checks whether anything changed: a different total or a
  // different newest album. Only then is the list refetched. Checked once
  // the list is in, and whenever the tab or home-screen app comes back into
  // view. "Once the list is in", not on mount: after a reload the list is
  // restored from IndexedDB asynchronously, so at mount there's nothing
  // cached yet to compare with, and the restored copy (under staleTime)
  // wouldn't be refetched either; a new album then never showed.
  const queryClient = useQueryClient();
  const savedAlbumsKey = library.savedAlbumsKey;
  const fetchPage = library.fetchSavedAlbums;
  const hasLoadedPages = Boolean(data?.pages.length);
  useEffect(() => {
    if (library.mode !== "spotify" || !hasLoadedPages) return;
    let isChecking = false;
    async function checkForChanges() {
      if (isChecking || document.visibilityState !== "visible") return;
      const cachedFirstPage = queryClient.getQueryData<
        InfiniteData<SavedAlbumsResponse>
      >(savedAlbumsKey)?.pages[0];
      if (!cachedFirstPage) return;
      isChecking = true;
      try {
        const latest = await fetchPage(1, 0);
        const changed =
          latest.total !== cachedFirstPage.total ||
          latest.items[0]?.album.id !== cachedFirstPage.items[0]?.album.id;
        if (changed) {
          void queryClient.invalidateQueries({ queryKey: savedAlbumsKey });
        }
      } catch (error) {
        console.warn("[albumshelf] Could not check for new albums:", error);
      } finally {
        isChecking = false;
      }
    }
    void checkForChanges();
    document.addEventListener("visibilitychange", checkForChanges);
    return () =>
      document.removeEventListener("visibilitychange", checkForChanges);
    // savedAlbumsKey is a new array each render; the mode identifies it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library.mode, queryClient, hasLoadedPages]);

  // The grid calls this as the user nears the last loaded album, so pages
  // load on demand instead of all up front.
  function handleReachEnd() {
    if (hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }

  // Kept whole (not just .album): added_at drives the order.
  const items: SavedAlbum[] = useMemo(
    () => sortNewestFirst(data?.pages.flatMap((page) => page.items) ?? []),
    [data],
  );
  // Set from the Header's tabs via ?type=. Filtering only what's loaded so
  // far: a short filtered row still trips the grid's onReachEnd sentinel,
  // so more pages keep arriving until there's enough to fill it.
  const filter = useAlbumTypeFilter();
  const visibleItems = useMemo(
    () => items.filter((item) => matchesAlbumTypeFilter(item.album, filter)),
    [items, filter],
  );
  const visibleAlbums: SpotifyAlbum[] = useMemo(
    () => visibleItems.map((item) => item.album),
    [visibleItems],
  );
  // ...except when nothing matches yet: no items means no sentinel, so
  // keep paging from here until something matches or the library ends.
  const isSearchingForMatches =
    filter !== null && visibleAlbums.length === 0 && Boolean(hasNextPage);
  useEffect(() => {
    if (isSearchingForMatches && !isFetchingNextPage) void fetchNextPage();
  }, [isSearchingForMatches, isFetchingNextPage, fetchNextPage]);
  // Ready as soon as the first page is in; later pages append to the end
  // of the row as they arrive.
  const positionKey = `${library.mode}:${filter ?? "all"}`;
  const status: "loading" | "ready" | "error" =
    queryStatus === "error"
      ? "error"
      : queryStatus === "success"
        ? "ready"
        : "loading";

  function handleSelectAlbum(
    album: SpotifyAlbum,
    coverEl: HTMLImageElement | null,
  ) {
    if (coverEl) {
      // The clicked item's ancestor wrapper (AlbumItemWrapper, the only
      // element in the chain useCenterAnimation tags with data-focused)
      // is under its continuous tween control — snap it flat first so the
      // Flip always captures a clean rectangle, never a mid-tilt 3D state.
      const itemWrapperEl = coverEl.closest<HTMLElement>("[data-focused]");
      if (itemWrapperEl) snapGridItemFlat(itemWrapperEl);

      const flipState = captureFlipState(coverEl);
      setPendingFlip({
        albumId: album.id,
        direction: "forward",
        flipState,
        titleState: captureTextMorph(
          itemWrapperEl?.querySelector<HTMLElement>('[data-morph="title"]'),
        ),
        artistState: captureTextMorph(
          itemWrapperEl?.querySelector<HTMLElement>('[data-morph="artist"]'),
        ),
      });
    }
    navigate(`/albums/${album.id}`, { state: { album } });
  }

  // The header's random pick: travel along the row to the album first, so
  // the coverflow animation plays, then open it like a click would. False
  // when it isn't in the row, and the header navigates directly.
  useRegisterCoverflowOpener(async (album) => {
    const grid = gridRef.current;
    if (!grid) return false;
    const coverEl = await grid.scrollToAlbum(album.id);
    if (coverEl === undefined) return false;
    // Unmounted mid-scroll (the user left, or switched tabs): drop it.
    if (gridRef.current !== grid) return true;
    handleSelectAlbum(album, coverEl);
    return true;
  });

  // A reload restores the album list from IndexedDB, so the grid can show
  // it while the account check (/me) is still in flight — the list is
  // refetched in the background once that succeeds. Only an empty cache
  // waits on the account first.
  if (library.mode === "pending") return null;
  if (library.mode === "spotify" && !isAuthenticated && items.length === 0) {
    return <StatusMessage>Loading your account…</StatusMessage>;
  }

  return (
    <>
      {status === "loading" && (
        <StatusMessage>
          {isDemo ? "Loading the demo library…" : "Loading your saved albums…"}
        </StatusMessage>
      )}
      {status === "error" && (
        <StatusMessage>
          Could not load your albums. Please try logging in again.
        </StatusMessage>
      )}
      {status === "ready" && items.length === 0 && (
        <StatusMessage>
          {isDemo
            ? "The demo library is empty. Run npm run demo:build to generate it."
            : "No saved albums found on this Spotify account."}
        </StatusMessage>
      )}
      {status === "ready" && items.length > 0 && isSearchingForMatches && (
        <StatusMessage>Looking through your library…</StatusMessage>
      )}
      {status === "ready" &&
        items.length > 0 &&
        visibleAlbums.length === 0 &&
        !isSearchingForMatches && (
          <StatusMessage>
            {filter === "singles"
              ? "No singles or EPs in your saved albums."
              : "No full albums in your saved albums."}
          </StatusMessage>
        )}
      {status === "ready" && visibleAlbums.length > 0 && (
        // Keyed by filter so switching tabs starts a fresh row (scrolled to
        // the first match, with focus/spacing state reset) instead of
        // reshuffling items under the current scroll position.
        <AlbumGrid
          key={filter ?? "all"}
          ref={gridRef}
          albums={visibleAlbums}
          initialAlbumId={getLastCenteredAlbum(positionKey)}
          onSettle={(albumId) => setLastCenteredAlbum(positionKey, albumId)}
          onSelectAlbum={handleSelectAlbum}
          onReachEnd={handleReachEnd}
          // Only once the whole library is in: before that, the end of
          // the row isn't the end of the list.
          endCard={
            hasNextPage ? undefined : (
              <EndCard>
                {isDemo && (
                  <EndConnectLink to="/connect">
                    Connect your Spotify app
                  </EndConnectLink>
                )}
                <SiteCredits compact />
              </EndCard>
            )
          }
        />
      )}
    </>
  );
}
