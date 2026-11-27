import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import type { ReactNode } from "react";
import styled from "styled-components";
import { Album } from "../Album";
import type { SpotifyAlbum } from "../../lib/spotify/types";
import { useCenterAnimation } from "../../hooks/useCenterAnimation";
import { useDragScroll } from "../../hooks/useDragScroll";
import { useHideChromeWhileScrolling } from "../../hooks/useHideChromeWhileScrolling";
import { useVisibleRange } from "../../hooks/useVisibleRange";
import { useAlbumTransition } from "../../context/AlbumTransitionContext";
import {
  runCoverFlip,
  runTextMorph,
  snapGridItemFlat,
} from "../../hooks/useAlbumFlip";

// A programmatic scroll (scrollToAlbum) counts as finished at scrollend,
// or once no scroll event has come for this long where there's no
// scrollend; the cap covers a scroll that never starts or never settles.
const SCROLL_IDLE_MS = 150;
const SCROLL_MAX_WAIT_MS = 3000;
// After the row stops: long enough for useCenterAnimation's focus tween
// (0.3s) to finish, so the picked cover is seen flat and centered before
// it flies off to its page.
const FOCUS_SETTLE_MS = 400;

const wait = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));

// How far a slot's center is from where scroll-snap centers things: the
// middle of the scrollport minus its scroll-padding. On mobile that padding
// is the header (and the player, or the home's intro), so the snap center
// sits below the box's own; aiming at the box's center (scrollIntoView's
// "center") lands a neighbor in focus, or makes the browser re-snap.
function offsetFromSnapCenter(scroller: HTMLElement, slot: HTMLElement): number {
  const style = getComputedStyle(scroller);
  const padding = (value: string) => Number.parseFloat(value) || 0;
  const scrollerRect = scroller.getBoundingClientRect();
  const slotRect = slot.getBoundingClientRect();
  if (style.flexDirection !== "column") {
    const start = scrollerRect.left + padding(style.scrollPaddingLeft);
    const end = scrollerRect.right - padding(style.scrollPaddingRight);
    return slotRect.left + slotRect.width / 2 - (start + end) / 2;
  }
  const start = scrollerRect.top + padding(style.scrollPaddingTop);
  const end = scrollerRect.bottom - padding(style.scrollPaddingBottom);
  return slotRect.top + slotRect.height / 2 - (start + end) / 2;
}

// Along the row's own axis: sideways on desktop and sideways phones,
// vertical in portrait.
function scrollRowBy(
  scroller: HTMLElement,
  offset: number,
  behavior: ScrollBehavior,
) {
  const isHorizontal = getComputedStyle(scroller).flexDirection !== "column";
  scroller.scrollBy(
    isHorizontal ? { left: offset, behavior } : { top: offset, behavior },
  );
}

// Puts `slot` on the snap center with an absolute position, not a relative
// scrollBy. Right after the row mounts, WebKit still has its own initial
// scroll adjustment pending: scrollTop reads 30 while a ~550px jump is
// queued, and a relative scrollBy got added on top of it, so iOS showed
// the wrong album until the correction below. The target is computed from
// a scrollTop and rects read in the same layout, so it's consistent, and
// an absolute scrollTo overrides whatever was pending.
function scrollRowToSlot(scroller: HTMLElement, slot: HTMLElement) {
  const offset = offsetFromSnapCenter(scroller, slot);
  if (getComputedStyle(scroller).flexDirection !== "column") {
    scroller.scrollTo({ left: scroller.scrollLeft + offset, behavior: "instant" });
  } else {
    scroller.scrollTo({ top: scroller.scrollTop + offset, behavior: "instant" });
  }
}

// Centers `slot` on the snap point at once, with scroll-snap off until the
// focus tween (useCenterAnimation, 0.3s) has settled. Turned back on any
// sooner, the browser re-snaps while the items are still tweening: in
// portrait neighbors sit only ~55px of scroll apart, so it lands on the
// one next to the target (and iOS Safari animates the correction, a
// visible lag). Before snap comes back, the row is lined up again, so the
// target is already the nearest snap point and nothing moves. Returns a
// cleanup that restores snap right away.
//
// Checked again over the next few frames: in a freshly mounted row, WebKit
// clamps that scrollTo to a stale maximum (its scroll range lags the layout
// within the same task, even though scrollHeight is already right), so a
// target past it stopped short, two or three albums early, until the
// correction at FOCUS_SETTLE_MS. By the next frame the range is current.
const PLACE_RETRY_FRAMES = 3;

function placeRowAt(scroller: HTMLElement, slot: HTMLElement): () => void {
  scroller.style.scrollSnapType = "none";
  scrollRowToSlot(scroller, slot);

  let retriesLeft = PLACE_RETRY_FRAMES;
  let frame = 0;
  const retry = () => {
    if (Math.abs(offsetFromSnapCenter(scroller, slot)) < 1) return;
    scrollRowToSlot(scroller, slot);
    if (--retriesLeft > 0) frame = requestAnimationFrame(retry);
  };
  frame = requestAnimationFrame(retry);

  let restored = false;
  const restoreSnap = () => {
    if (restored) return;
    restored = true;
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    const rest = offsetFromSnapCenter(scroller, slot);
    if (Math.abs(rest) >= 1) scrollRowBy(scroller, rest, "instant");
    scroller.style.scrollSnapType = "";
  };
  const timer = window.setTimeout(restoreSnap, FOCUS_SETTLE_MS);
  return restoreSnap;
}

// Resolves when the scroller stops moving (see SCROLL_IDLE_MS).
function waitForScrollEnd(scroller: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    let idleTimer = 0;
    const done = () => {
      window.clearTimeout(idleTimer);
      window.clearTimeout(maxTimer);
      scroller.removeEventListener("scrollend", done);
      scroller.removeEventListener("scroll", onScroll);
      resolve();
    };
    const onScroll = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(done, SCROLL_IDLE_MS);
    };
    const maxTimer = window.setTimeout(done, SCROLL_MAX_WAIT_MS);
    if ("onscrollend" in window) {
      scroller.addEventListener("scrollend", done);
    } else {
      scroller.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
  });
}

// Asks for the next page once the item this far from the end comes into
// view, so it's usually loaded before the user reaches the last cover.
const LOAD_MORE_AHEAD = 10;

// Share of the row each slot reserves on desktop, by viewport width: a
// narrower window shows fewer, larger covers instead of the same count
// shrunk down. Unfocused items only render at a fraction of their box (see
// useCenterAnimation's scale/rotate and negative margins), so ~3.5 here
// still means ~8 covers on screen. Static per breakpoint, not tied to
// scroll/focus state, so it can't cause the scroll-snap blip an animated
// width/margin did.
const ALBUMS_PER_VIEW = { base: 2.5, xl: 3, xxl: 3 } as const;
const XXL_BREAKPOINT = "1600px";
const ROW_PADDING_X_PX = 40; // theme.space.xl, both sides
const MOBILE_COVER_INSET_PX = 112; // theme.space.lg + AlbumItemPerspective's 32px, both sides

// The cover's rendered width for each layout, so the browser picks the
// smallest Spotify size (640/300/64) that still looks sharp.
const COVER_SIZES = [
  `(max-width: 768px) calc(100vw - ${MOBILE_COVER_INSET_PX}px)`,
  `(max-width: 1279px) calc((100vw - ${ROW_PADDING_X_PX * 2}px) / ${ALBUMS_PER_VIEW.base})`,
  `(max-width: 1599px) calc((100vw - ${ROW_PADDING_X_PX * 2}px) / ${ALBUMS_PER_VIEW.xl})`,
  `calc((100vw - ${ROW_PADDING_X_PX * 2}px) / ${ALBUMS_PER_VIEW.xxl})`,
].join(", ");

// Room kept under the focused cover for its title and artist lines.
const DETAILS_RESERVE = "3.5rem";

const ScrollRow = styled.section`
  --album-width: ${100 / ALBUMS_PER_VIEW.base}%;
  // Space between the covers and the header/player above and below.
  --row-padding-block: ${({ theme }) => theme.space.lg};
  // The slot's actual width: --album-width, unless the cover (as tall as it
  // is wide) plus its details wouldn't fit between the header and player —
  // phones in landscape, short windows. 100cqh is the page's height (see
  // AlbumViewPage's Page), the row runs under the header and player, hence
  // subtracting them and the row's own vertical padding.
  --album-size: min(
    var(--album-width),
    calc(
      100cqh - var(--header-height, 0px) - var(--footer-height, 0px) -
        2 * var(--row-padding-block) - ${DETAILS_RESERVE}
    )
  );
  height: 100%;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  overflow-x: auto;
  // Scrolls one way only: a few px of vertical overflow (the horizontal
  // scrollbar's height, 3D-tilted covers) would add a stray vertical bar.
  overflow-y: hidden;
  scroll-snap-type: x mandatory;
  // The row places itself (placeRowAt, scrollToAlbum, scroll-snap), so the
  // browser's scroll anchoring only fights it. In WebKit, items mounting
  // around the restored album made anchoring push the row ~550px (two
  // albums) right after it was placed, and with snap on, anchoring and
  // snapping can keep correcting each other: the return-from-album flicker
  // on iOS.
  overflow-anchor: none;
  padding: ${({ theme }) => theme.space.lg} ${({ theme }) => theme.space.xl};
  // The row runs under the header and player (see App's AppShell) so the
  // focused cover's glow shows through them; this keeps the covers, and
  // scroll-snap's idea of "center", within the area between the two.
  padding-block: calc(var(--header-height, 0px) + var(--row-padding-block))
    calc(var(--footer-height, 0px) + var(--row-padding-block));
  scroll-padding-block: var(--header-height, 0px) var(--footer-height, 0px);
  -webkit-overflow-scrolling: touch;

  // Mouse users drag the row (see useDragScroll); touch scrolls natively.
  @media (hover: hover) and (pointer: fine) {
    cursor: grab;

    &[data-dragging="true"] {
      cursor: grabbing;
      user-select: none;
    }
  }

  @media (min-width: ${({ theme }) => theme.breakpoint.xl}) {
    --album-width: ${100 / ALBUMS_PER_VIEW.xl}%;
  }

  @media (min-width: ${XXL_BREAKPOINT}) {
    --album-width: ${100 / ALBUMS_PER_VIEW.xxl}%;
  }

  // Covers are capped by the little height there is: tighter padding for
  // a bigger focused cover (and so fewer, larger albums across the row).
  @media ${({ theme }) => theme.query.shortLandscape} {
    --row-padding-block: ${({ theme }) => theme.space.sm};
  }

  @media ${({ theme }) => theme.query.mobile} {
    flex-direction: column;
    overflow-x: hidden;
    overflow-y: auto;
    scroll-snap-type: y mandatory;
    gap: ${({ theme }) => theme.space.xs};
    padding: ${({ theme }) => theme.space.lg};
    padding-block: calc(var(--header-height, 0px) + ${({ theme }) => theme.space.lg})
      calc(var(--footer-height, 0px) + ${({ theme }) => theme.space.lg});
  }
`;

const FOCUSED_SCALE = 1;

// A local, per-item perspective — rather than one shared on ScrollRow —
// so every unfocused item's 3D tilt looks identical regardless of how far
// it sits from the scroller's center. A shared perspective has a single
// fixed vanishing point, which makes items further from center appear
// increasingly skewed even though their own rotation value never changes.
//
// It's also the snap target, not AlbumItemWrapper inside it: the wrapper is
// what useCenterAnimation rotates, scales and (in portrait) shifts by the
// peek offset. WebKit takes snap areas from transformed boxes, so on iOS
// every focus tween moved the snap points: Safari re-snapped toward a
// neighbor, which moved the focus, which moved the points again, and the
// row flickered between two albums without stopping. This box is never
// transformed, and it's the one useCenterAnimation measures to pick the
// focused album, so snap and focus always agree. Unmounted slots
// (placeholders) are snap points too, which keeps a long fling landing on
// a slot boundary.
const AlbumItemPerspective = styled.div`
  position: relative;
  flex: 0 0 auto;
  width: var(--album-size);
  scroll-snap-align: center;
  perspective: 2000px;
  perspective-origin: 50% 50%;
  // Pulls neighbors in under each other; the px values are set on ScrollRow
  // by useCenterAnimation (they depend on the slot's measured size). Lives
  // in CSS rather than per-element tweens so slots that aren't mounted as
  // real items still get it and the row's geometry never shifts.
  margin-inline: var(--gap-margin, 0px);

  &[data-gap-focused="true"] {
    margin-inline: var(--gap-margin-focused, 0px);
  }

  @media ${({ theme }) => theme.query.mobile} {
    width: 100%;
    // Room on the right for the focused album's vertical title line (see
    // AlbumDetails); mirrored on the left so the cover stays centered.
    padding-inline: 32px;
    margin-inline: 0;
    margin-block: var(--gap-margin, 0px);

    &[data-gap-focused="true"] {
      margin-inline: 0;
      margin-block: var(--gap-margin-focused, 0px);
    }
  }
`;

// Stands in for an off-screen album: same box as the cover (the only
// in-flow part of an item on mobile, where its height matters), with none
// of its image, blur layers or 3D transforms.
const SlotPlaceholder = styled.div`
  aspect-ratio: 1 / 1;
`;

// Tweened by useCenterAnimation; deliberately not a snap target (see
// AlbumItemPerspective).
const AlbumItemWrapper = styled.div`
  position: relative;
  transform-style: preserve-3d;
`;

// Without these, the first/last album can never be scrolled far enough for
// its own center to reach the viewport's center — there's no room before
// the first item or after the last for scroll-snap to scroll into. Each
// spacer is half the viewport minus half an item, so together with half
// the item's own width/height they add up to exactly half the viewport.
// This mirrors AlbumItemPerspective's static CSS width (--album-size/100%, never
// touched by the animation hook's transforms), not anything derived from
// the item's animated/rendered size, so it stays correct regardless of the
// rotate/scale the hook applies.
// On mobile the item's height is intrinsic (a 1:1 cover scaled to ~viewport
// width, plus a title/artist line), not a fixed percentage, so half of it
// is approximated as 50vw + a small allowance for that text — close enough
// that first/last still land essentially centered.
const MOBILE_DETAILS_ALLOWANCE = 24;

// Between the spacer and the first/last item there's also the row's gap
// and that item's own margin, which is negative (useCenterAnimation pulls
// neighbors under each other via --gap-margin-focused). Both are taken
// back out of the spacer — otherwise the item stops short of the center,
// its neighbor ends up closer, and the first/last album can never be
// focused (the row would even start on the second one).
const EdgeSpacer = styled.div`
  flex: 0 0 auto;
  width: calc(
    50% - var(--album-size) / 2 - ${({ theme }) => theme.space.md} -
      var(--gap-margin-focused, 0px)
  );
  scroll-snap-align: none;

  @media ${({ theme }) => theme.query.mobile} {
    width: auto;
    height: calc(
      50% - 25vw - ${MOBILE_DETAILS_ALLOWANCE / 2}px -
        ${({ theme }) => theme.space.xs} - var(--gap-margin-focused, 0px)
    );
  }
`;

// The trailing spacer's content (endCard): mobile only, pinned to the
// spacer's bottom — the screen's bottom edge once the last album is
// centered, under it. Inside the spacer rather than after it, so it adds
// no scroll of its own and the last album still centers. Desktop's row
// runs sideways and keeps its credits elsewhere.
const EndCardSlot = styled.div`
  display: none;

  @media ${({ theme }) => theme.query.mobile} {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    height: 100%;
    padding: 0 ${({ theme }) => theme.space.sm};
  }
`;

interface AlbumSlotProps {
  album: SpotifyAlbum;
  index: number;
  /** Near the viewport: render the real album, otherwise a placeholder. */
  isMounted: boolean;
  onSelect: AlbumGridProps["onSelectAlbum"];
  registerItem: (index: number, el: HTMLElement | null) => void;
}

// Memoized so a window shift only re-renders the slots that mount or
// unmount, not every album in the (paginated, growing) row.
const AlbumSlot = memo(function AlbumSlot({
  album,
  index,
  isMounted,
  onSelect,
  registerItem,
}: AlbumSlotProps) {
  return (
    <AlbumItemPerspective data-slot={index}>
      {isMounted ? (
        <AlbumItemWrapper ref={(el) => registerItem(index, el)}>
          <Album
            album={album}
            index={index}
            onSelect={onSelect}
            sizes={COVER_SIZES}
          />
        </AlbumItemWrapper>
      ) : (
        <SlotPlaceholder />
      )}
    </AlbumItemPerspective>
  );
});

export interface AlbumGridHandle {
  /**
   * Scrolls the row to the album and waits for it to settle in focus.
   * Resolves with its cover (null if it didn't mount), or with undefined
   * right away when the album isn't in the row.
   */
  scrollToAlbum: (
    albumId: string,
  ) => Promise<HTMLImageElement | null | undefined>;
}

interface AlbumGridProps {
  ref?: React.Ref<AlbumGridHandle>;
  albums: SpotifyAlbum[];
  onSelectAlbum: (
    album: SpotifyAlbum,
    coverEl: HTMLImageElement | null,
  ) => void;
  /** Called when the user nears the end of the loaded albums. */
  onReachEnd?: () => void;
  /** Shown under the last album on mobile (credits, a call to action). */
  endCard?: ReactNode;
  /**
   * Album to start centered on when the row mounts (where the user left
   * it). Ignored when a reverse Flip from the album page brings its own.
   */
  initialAlbumId?: string;
  /** Called with the centered album's id each time the row comes to rest. */
  onSettle?: (albumId: string) => void;
}

export function AlbumGrid({
  ref,
  albums,
  onSelectAlbum,
  onReachEnd,
  endCard,
  initialAlbumId,
  onSettle,
}: AlbumGridProps) {
  const visibleAlbums = albums;
  const scrollerRef = useRef<HTMLElement>(null);
  // Only the mounted (near-viewport) items — everything that tilts,
  // tweens or gets measured per frame scales with this, not the list.
  const itemRefs = useRef<Map<number, HTMLElement>>(new Map());
  // Read through a ref so a new callback identity each parent render
  // doesn't tear down and rebuild the observer below.
  const onReachEndRef = useRef(onReachEnd);
  onReachEndRef.current = onReachEnd;
  const onSettleRef = useRef(onSettle);
  onSettleRef.current = onSettle;
  // The album the row last came to rest on (see the settle effect below).
  const settledIdRef = useRef<string | null>(null);
  // Set by the reverse Flip when it placed the row, so the plain restore
  // below (initialAlbumId) stands aside.
  const placedByFlipRef = useRef(false);
  const { peekPendingFlip, takePendingFlip } = useAlbumTransition();

  const registerItem = useCallback((index: number, el: HTMLElement | null) => {
    if (el) itemRefs.current.set(index, el);
    else itemRefs.current.delete(index);
  }, []);

  const getSlot = useCallback(
    (index: number) =>
      scrollerRef.current?.querySelector<HTMLElement>(
        `:scope > [data-slot="${index}"]`,
      ) ?? undefined,
    [],
  );

  // Returning from the detail page: start the window on that album so its
  // item is already mounted for the reverse Flip below. Otherwise on the
  // album the row was left on, if any (initialAlbumId).
  const range = useVisibleRange({
    scrollerRef,
    getSlot,
    count: visibleAlbums.length,
    initialIndex: Math.max(
      0,
      visibleAlbums.findIndex(
        (album) =>
          album.id === (peekPendingFlip("reverse")?.albumId ?? initialAlbumId),
      ),
    ),
  });

  useDragScroll({ scrollerRef, itemRefs });
  useHideChromeWhileScrolling(scrollerRef);

  // Watches one slot near the end of what's loaded; when it scrolls into
  // view, ask for more. Re-targets a later slot whenever a page arrives.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const sentinel = getSlot(
      Math.max(0, visibleAlbums.length - LOAD_MORE_AHEAD),
    );
    if (!scroller || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onReachEndRef.current?.();
        }
      },
      { root: scroller },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visibleAlbums.length, getSlot]);

  useCenterAnimation({
    scrollerRef,
    itemRefs,
    dep: `${range.start}:${range.end}:${visibleAlbums.length}`,
    focusedScale: FOCUSED_SCALE,
  });

  useImperativeHandle(
    ref,
    () => ({
      async scrollToAlbum(albumId) {
        const index = visibleAlbums.findIndex((album) => album.id === albumId);
        const scroller = scrollerRef.current;
        const slot = getSlot(index);
        if (index === -1 || !scroller || !slot) return undefined;

        const offsetFromCenter = () => offsetFromSnapCenter(scroller, slot);
        const scrollByOffset = (offset: number, behavior: ScrollBehavior) =>
          scrollRowBy(scroller, offset, behavior);

        // Snap off for the trip, as in useDragScroll: margins shift a little
        // as items mount along the way, so the smooth scroll's end can be a
        // few px off the pick's snap point, and mandatory snapping would
        // settle on whichever neighbor is nearer.
        scroller.style.scrollSnapType = "none";
        try {
          const offset = offsetFromCenter();
          // Already centered: there'd be no scroll, so no scrollend.
          if (Math.abs(offset) >= 2) {
            const reduceMotion = window.matchMedia(
              "(prefers-reduced-motion: reduce)",
            ).matches;
            const scrolled = waitForScrollEnd(scroller);
            scrollByOffset(offset, reduceMotion ? "instant" : "smooth");
            await scrolled;
          }
          // Margins shift a little as items mount and the focus gap closes
          // on the way, so line it up exactly before snap is back; snap
          // then keeps it, since it's now the nearest snap point.
          const rest = offsetFromCenter();
          if (Math.abs(rest) >= 1) scrollByOffset(rest, "instant");
        } finally {
          scroller.style.scrollSnapType = "";
        }
        await wait(FOCUS_SETTLE_MS);
        return (
          itemRefs.current.get(index)?.querySelector<HTMLImageElement>("img") ??
          null
        );
      },
    }),
    [visibleAlbums, getSlot],
  );

  // Reverse Flip: if the user is returning from the detail page, find the
  // matching item, scroll it to the snap center, snap it flat (guards
  // against useCenterAnimation's own scroll-triggered re-tweening racing
  // this), then Flip the detail page's hero image back into its position.
  // Scroll-snap stays off until the cover has landed: aimed with
  // scrollIntoView, the row sat a few px off the snap center (it ignores
  // scroll-padding), and iOS Safari re-snapped it with an animation of its
  // own mid-Flip, a visible lag. The focus gap also closes during the
  // Flip; with snap on, that layout shift re-snaps too.
  useLayoutEffect(() => {
    const pending = peekPendingFlip("reverse");
    if (!pending) return;

    const index = visibleAlbums.findIndex(
      (album) => album.id === pending.albumId,
    );
    const targetEl = itemRefs.current.get(index);
    const scroller = scrollerRef.current;
    const slot = getSlot(index);
    if (!targetEl || !scroller || !slot) return;

    const coverEl = targetEl.querySelector<HTMLImageElement>("img");
    if (!coverEl) return;

    placedByFlipRef.current = true;
    const restoreSnap = placeRowAt(scroller, slot);
    snapGridItemFlat(targetEl);

    const taken = takePendingFlip(pending.albumId, "reverse");
    if (!taken) return;
    // Hides the cover button's fill/glow/bezels (see Album's CoverButton)
    // until the image has landed, so nothing shows up under it mid-flight.
    runCoverFlip(taken.flipState, coverEl);
    runTextMorph(
      taken.titleState,
      targetEl.querySelector<HTMLElement>('[data-morph="title"]'),
    );
    runTextMorph(
      taken.artistState,
      targetEl.querySelector<HTMLElement>('[data-morph="artist"]'),
    );
    return restoreSnap;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleAlbums.length]);

  // Back on the album the row was left on (initialAlbumId) when no reverse
  // Flip did it: iOS's back swipe, the logo, a tab switch. Runs after the
  // Flip's effect and, like it, after useCenterAnimation has overlapped the
  // slots, so the measured position is the final one (see placeRowAt).
  // Only on mount: later pages arriving must not pull the row back.
  useLayoutEffect(() => {
    if (placedByFlipRef.current || !initialAlbumId) return;
    const index = visibleAlbums.findIndex(
      (album) => album.id === initialAlbumId,
    );
    const scroller = scrollerRef.current;
    const slot = getSlot(index);
    if (index <= 0 || !scroller || !slot) return;
    return placeRowAt(scroller, slot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // An album saved in Spotify meanwhile arrives at the front of the list
  // (the parent refetches it, see LibraryCoverflow). Slots keep their pixel
  // positions, so without this the row would show the album next to the
  // one being looked at. Instead it stays on that album, unless it was the
  // first one: then the newcomer takes the front, where it's meant to be
  // seen. Pages appended at the end don't change the first album, so they
  // never get here.
  const firstAlbumIdRef = useRef(visibleAlbums[0]?.id);
  useLayoutEffect(() => {
    const previousFirstId = firstAlbumIdRef.current;
    const firstId = visibleAlbums[0]?.id;
    if (firstId === previousFirstId) return;
    firstAlbumIdRef.current = firstId;
    const settledId = settledIdRef.current;
    if (!settledId || settledId === previousFirstId) return;
    const index = visibleAlbums.findIndex((album) => album.id === settledId);
    const scroller = scrollerRef.current;
    const slot = getSlot(index);
    if (index < 0 || !scroller || !slot) return;
    return placeRowAt(scroller, slot);
  }, [visibleAlbums, getSlot]);

  // Reports the centered album whenever the row comes to rest, so the
  // parent can bring it back next time (initialAlbumId). Read from the
  // focused item's cover rather than recomputed: useCenterAnimation has
  // already decided which one that is.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let idleTimer = 0;
    const report = () => {
      const id = scroller.querySelector<HTMLElement>(
        '[data-focused="true"] img[data-flip-id]',
      )?.dataset.flipId;
      if (!id) return;
      settledIdRef.current = id;
      onSettleRef.current?.(id);
    };
    const onScroll = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(report, SCROLL_IDLE_MS);
    };
    const supportsScrollend = "onscrollend" in window;
    // scrollend fires before useCenterAnimation's next frame has moved the
    // focus over, so give it that frame.
    const onScrollEnd = () => requestAnimationFrame(report);
    if (supportsScrollend) {
      scroller.addEventListener("scrollend", onScrollEnd, { passive: true });
    } else {
      scroller.addEventListener("scroll", onScroll, { passive: true });
    }
    return () => {
      window.clearTimeout(idleTimer);
      scroller.removeEventListener("scrollend", onScrollEnd);
      scroller.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <>
      <ScrollRow ref={scrollerRef} aria-label="Saved albums">
        <EdgeSpacer aria-hidden="true" />
        {visibleAlbums.map((album, index) => (
          <AlbumSlot
            key={album.id}
            album={album}
            index={index}
            isMounted={index >= range.start && index <= range.end}
            onSelect={onSelectAlbum}
            registerItem={registerItem}
          />
        ))}
        {endCard ? (
          <EdgeSpacer>
            <EndCardSlot>{endCard}</EndCardSlot>
          </EdgeSpacer>
        ) : (
          <EdgeSpacer aria-hidden="true" />
        )}
      </ScrollRow>
    </>
  );
}
