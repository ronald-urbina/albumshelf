import { useLayoutEffect } from "react";
import gsap from "gsap";

const TWEEN_DURATION = 0.3;
const FOCUSED_OPACITY = 1;
const UNFOCUSED_OPACITY = 1;
const UNFOCUSED_ROTATION = 65;
const UNFOCUSED_SCALE_Y = 0.5;
const UNFOCUSED_SIDE_MARGIN_RATIO = -0.3;
// Same as unfocused so the centered item doesn't open up extra space
// around itself; set to 0 to bring that breathing room back.
const FOCUSED_SIDE_MARGIN_RATIO = UNFOCUSED_SIDE_MARGIN_RATIO;
// Portrait (vertical) layout: unfocused items are squashed by rotateX +
// scaleY, so they render far smaller than their box and need a stronger
// pull to sit close together. Focused matches it so no extra space opens
// up around the centered item.
const UNFOCUSED_VERTICAL_MARGIN_RATIO = -0.4;
const FOCUSED_VERTICAL_MARGIN_RATIO = UNFOCUSED_VERTICAL_MARGIN_RATIO;
// Portrait: how far (share of the slot's height) unfocused items move away
// from the focused one — those above up, those below down — so the albums
// just before and after peek out instead of hiding behind it. A transform,
// not margin: margins differing between focused and unfocused items would
// shift the row's layout every time focus moves on, and scroll-snap would
// visibly re-snap (and the random pick's scroll would miss its target).
const VERTICAL_PEEK_RATIO = 0.3;
const SCROLL_SETTLE_DELAY = 120;

interface CenterAnimationOptions {
  /** Scroll container — horizontal or vertical, detected from its own scroll state. */
  scrollerRef: React.RefObject<HTMLElement | null>;
  /** Live map of item index -> element currently mounted. */
  itemRefs: React.RefObject<Map<number, HTMLElement>>;
  /** Bump this when the set of mounted items changes (e.g. list re-render). */
  dep: unknown;
  /**
   * How much to scale up the focused item on desktop, to compensate when
   * the caller's item box is smaller than a "full size" reference (e.g.
   * shrinking the box so unfocused items pack tighter would otherwise
   * shrink the focused item too). Defaults to 1 (no compensation).
   */
  focusedScale?: number;
}

/**
 * Fades every mounted item to UNFOCUSED_OPACITY except whichever one sits
 * closest to the scroller's center (along whichever axis it actually
 * scrolls), which stays at FOCUSED_OPACITY. Re-evaluated once per frame
 * while scrolling; axis is picked per call from the scroller's own computed
 * flex-direction (rather than scrollWidth/scrollHeight, which can be
 * skewed by descendants' 3D transforms) so it keeps working across the
 * mobile (vertical) / desktop (horizontal) layout switch.
 */
export function useCenterAnimation({
  scrollerRef,
  itemRefs,
  dep,
  focusedScale = 1,
}: CenterAnimationOptions) {
  // A layout effect, not a passive one: the first applyGapClosing sets the
  // negative margins that overlap the slots, and AlbumGrid's reverse Flip
  // (a layout effect declared after this hook, so it runs after it)
  // measures where to scroll with them already in place. As a passive
  // effect the margins came a frame late: the Flip aimed at the
  // unoverlapped layout (in portrait, ~4x taller), the row then shrank
  // under it, and a different album ended up centered.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    // Reads every bit of geometry up front, before any style/attribute
    // writes. Interleaving a write (zIndex, data-focused) with the next
    // item's getBoundingClientRect forces a full synchronous layout per
    // item — that per-item reflow on every scroll event was the lag.
    // Measures the untransformed AlbumItemPerspective parent rather than
    // the tweened item itself; its center is the same point the item
    // rotates/scales around.
    // The axis only changes with the layout breakpoint, so it's read on
    // mount/resize instead of forcing a style recalc on every scroll frame.
    let isHorizontal = getComputedStyle(scroller).flexDirection !== "column";

    const measure = () => {
      const rect = scroller.getBoundingClientRect();
      // Vertically, the scroller runs under the header and player, so its
      // center is that of the clear area between them (its scroll-padding,
      // which is also where scroll-snap centers items).
      let containerCenter = rect.left + rect.width / 2;
      if (!isHorizontal) {
        const style = getComputedStyle(scroller);
        const top = parseFloat(style.scrollPaddingTop) || 0;
        const bottom = parseFloat(style.scrollPaddingBottom) || 0;
        containerCenter = rect.top + top + (rect.height - top - bottom) / 2;
      }

      const items: { el: HTMLElement; center: number }[] = [];
      let closestEl: HTMLElement | null = null;
      let closestDistance = Infinity;

      itemRefs.current.forEach((el) => {
        const itemRect = (el.parentElement ?? el).getBoundingClientRect();
        const center = isHorizontal
          ? itemRect.left + itemRect.width / 2
          : itemRect.top + itemRect.height / 2;
        items.push({ el, center });

        const distance = Math.abs(center - containerCenter);
        if (distance < closestDistance) {
          closestDistance = distance;
          closestEl = el;
        }
      });

      // Every slot is the same size; read with the rest of the geometry,
      // before applyFocus starts writing styles.
      const slotSize = items[0]?.el.parentElement?.offsetHeight ?? 0;

      return { isHorizontal, containerCenter, items, closestEl, slotSize };
    };

    // Runs (at most once per frame) while scrolling: opacity/rotation/scale
    // are pure transforms, so animating them mid-scroll never touches
    // layout and can't confuse the browser's native scroll-snap targeting.
    const applyFocus = () => {
      const { isHorizontal, containerCenter, items, closestEl, slotSize } =
        measure();
      const peek = Math.round(slotSize * VERTICAL_PEEK_RATIO);

      for (const { el, center } of items) {
        const isFocused = el === closestEl;
        // Items before the focused one tilt one way, items after tilt the
        // other — like pages fanning open from a central spine, rather
        // than every unfocused item leaning the same direction.
        const sign = center < containerCenter ? 1 : -1;

        // Each pass only touches items whose focus or tilt side actually
        // changed — on a typical scroll frame that's zero to two items,
        // not the whole (paginated, growing) list. Kept on the element so
        // snapGridItemFlat can clear it and force a re-apply.
        const state = `${isFocused}|${sign}|${isHorizontal}|${peek}`;
        const previousState = el.dataset.centerState;
        if (previousState === state) continue;
        el.dataset.centerState = state;
        // Freshly mounted by the grid's windowing (off-screen, so there's
        // nothing to see): jump straight to the pose instead of tweening
        // from flat. snapGridItemFlat resets to "", not undefined, so its
        // re-tween still animates.
        const duration = previousState === undefined ? 0 : TWEEN_DURATION;

        // Set immediately rather than tweened — zIndex is numeric, so
        // gsap.to would interpolate it 0 -> 1 over TWEEN_DURATION and the
        // item wouldn't become topmost until its rotation had finished.
        // Set on the parent (AlbumItemPerspective), not el itself — the
        // parent is what actually overlaps neighbors once applyGapClosing
        // pulls it in via negative margin, so stacking has to be resolved
        // at that level.
        const perspectiveEl = el.parentElement;
        if (perspectiveEl) {
          gsap.set(perspectiveEl, { zIndex: isFocused ? 1 : 0 });
        }

        // Drives AlbumDetails' slide-down reveal and the cover glow (both
        // pure CSS gated on this attribute).
        el.dataset.focused = isFocused ? "true" : "false";

        gsap.to(el, {
          duration,
          overwrite: "auto",
          opacity: isFocused ? FOCUSED_OPACITY : UNFOCUSED_OPACITY,
          rotateY: isFocused ? 0 : isHorizontal ? sign * UNFOCUSED_ROTATION : 0,
          // Fixed, single-direction tilt on portrait — unlike desktop's
          // fanning effect, every unfocused item here rotates the same
          // way regardless of which side of the focused item it's on.
          rotateX: isFocused ? 0 : isHorizontal ? 0 : -UNFOCUSED_ROTATION,
          scale: isFocused ? (isHorizontal ? focusedScale : 1) : 0.75,
          scaleY: isFocused || isHorizontal ? 1 : UNFOCUSED_SCALE_Y,
          // Portrait: away from the focused album (sign is +1 above it).
          y: isFocused || isHorizontal ? 0 : -sign * peek,
          ease: "power2.out",
        });
      }
    };

    // Runs only once scrolling has settled: margin is a real layout
    // property, so changing it mid-scroll (or on a click-triggered jump)
    // shifts every item's position while the browser is simultaneously
    // computing where scroll-snap should land. Every slot is the same
    // size, so the margins are two CSS variables on the scroller (read by
    // AlbumItemPerspective) rather than a tween per element — that also
    // covers slots the grid hasn't mounted as real items.
    let gapFocusedEl: HTMLElement | null = null;
    const applyGapClosing = () => {
      const { closestEl } = measure();
      const perspectiveEl = (closestEl as HTMLElement | null)?.parentElement;
      if (!perspectiveEl) return;

      // Margin sits outside the border box, so offsetWidth/offsetHeight
      // always reflect the slot's true size regardless of margins applied.
      const size = isHorizontal
        ? perspectiveEl.offsetWidth
        : perspectiveEl.offsetHeight;
      const [unfocusedRatio, focusedRatio] = isHorizontal
        ? [UNFOCUSED_SIDE_MARGIN_RATIO, FOCUSED_SIDE_MARGIN_RATIO]
        : [UNFOCUSED_VERTICAL_MARGIN_RATIO, FOCUSED_VERTICAL_MARGIN_RATIO];
      scroller.style.setProperty(
        "--gap-margin",
        `${Math.round(size * unfocusedRatio)}px`,
      );
      scroller.style.setProperty(
        "--gap-margin-focused",
        `${Math.round(size * focusedRatio)}px`,
      );

      if (gapFocusedEl !== perspectiveEl) {
        if (gapFocusedEl) delete gapFocusedEl.dataset.gapFocused;
        perspectiveEl.dataset.gapFocused = "true";
        gapFocusedEl = perspectiveEl;
      }
    };

    // Scroll can fire several times per frame (wheel, scrollbar drag,
    // useDragScroll's scrollLeft writes); one pass per frame is enough.
    let focusFrame = 0;
    const scheduleFocus = () => {
      if (focusFrame) return;
      focusFrame = requestAnimationFrame(() => {
        focusFrame = 0;
        applyFocus();
      });
    };

    let settleTimeout: ReturnType<typeof setTimeout> | undefined;
    const scheduleGapClosing = () => {
      clearTimeout(settleTimeout);
      settleTimeout = setTimeout(applyGapClosing, SCROLL_SETTLE_DELAY);
    };

    const supportsScrollend = "onscrollend" in window;

    applyFocus();
    applyGapClosing();
    scroller.addEventListener("scroll", scheduleFocus, { passive: true });
    if (supportsScrollend) {
      scroller.addEventListener("scrollend", applyGapClosing, {
        passive: true,
      });
    } else {
      scroller.addEventListener("scroll", scheduleGapClosing, {
        passive: true,
      });
    }

    const resizeObserver = new ResizeObserver(() => {
      isHorizontal = getComputedStyle(scroller).flexDirection !== "column";
      applyFocus();
      applyGapClosing();
    });
    resizeObserver.observe(scroller);

    return () => {
      cancelAnimationFrame(focusFrame);
      clearTimeout(settleTimeout);
      scroller.removeEventListener("scroll", scheduleFocus);
      if (supportsScrollend) {
        scroller.removeEventListener("scrollend", applyGapClosing);
      } else {
        scroller.removeEventListener("scroll", scheduleGapClosing);
      }
      resizeObserver.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollerRef, itemRefs, dep]);
}
