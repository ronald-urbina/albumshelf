import { useEffect } from "react";

// Movement below this still counts as a click, not a drag.
const DRAG_THRESHOLD_PX = 5;
// How far a release keeps travelling: this many ms of the drag's last
// velocity, projected forward before picking the item to settle on.
const MOMENTUM_MS = 250;
// Pausing longer than this before releasing means no momentum at all.
const MOMENTUM_STALE_MS = 80;
// Fallback for browsers without scrollend.
const SNAP_RESTORE_FALLBACK_MS = 700;
// A pause in wheel events this long ends the wheel "gesture": the row then
// settles on the nearest item, like a released drag.
const WHEEL_SETTLE_MS = 150;
// WheelEvent.deltaMode: deltas in lines (Firefox with some mice) or pages.
const WHEEL_LINE_PX = 40;

interface DragScrollOptions {
  scrollerRef: React.RefObject<HTMLElement | null>;
  /** The snap targets; release settles on whichever lands nearest center. */
  itemRefs: React.RefObject<Map<number, HTMLElement>>;
}

/**
 * Lets a mouse drag the horizontal coverflow the way a finger swipes it.
 * Touch and pen already scroll natively, and the portrait (column) layout
 * is touch-first, so this only engages for mouse pointers on the
 * horizontal row.
 *
 * Scroll-snap is switched off for the duration of the drag (it would
 * fight every scrollLeft write) and only restored once the release's
 * smooth scroll onto the chosen item has finished — restoring it any
 * earlier makes the browser re-snap instantly and cut the animation.
 *
 * A mouse wheel scrolls the row sideways too: its vertical deltas move the
 * row the same way (snap off), and a pause settles it like a release.
 */
export function useDragScroll({ scrollerRef, itemRefs }: DragScrollOptions) {
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    let pointerId: number | null = null;
    let isDragging = false;
    let startX = 0;
    let startScrollLeft = 0;
    let lastX = 0;
    let lastTime = 0;
    let velocity = 0; // px per ms, positive = pointer moving right
    let suppressClick = false;
    let restoreTimeout: ReturnType<typeof setTimeout> | undefined;

    const restoreSnap = () => {
      clearTimeout(restoreTimeout);
      scroller.removeEventListener("scrollend", restoreSnap);
      scroller.style.scrollSnapType = "";
    };

    const settleOnNearestItem = () => {
      const rect = scroller.getBoundingClientRect();
      const containerCenter = rect.left + rect.width / 2;
      // Scrolling right moves content left, hence the minus.
      const projectedScroll = -velocity * MOMENTUM_MS;

      let bestOffset = 0;
      let bestDistance = Infinity;
      itemRefs.current.forEach((el) => {
        const itemRect = el.getBoundingClientRect();
        const offset = itemRect.left + itemRect.width / 2 - containerCenter;
        const distance = Math.abs(offset - projectedScroll);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestOffset = offset;
        }
      });

      scroller.addEventListener("scrollend", restoreSnap, { once: true });
      restoreTimeout = setTimeout(restoreSnap, SNAP_RESTORE_FALLBACK_MS);
      scroller.scrollTo({
        left: scroller.scrollLeft + bestOffset,
        behavior: "smooth",
      });
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      if (getComputedStyle(scroller).flexDirection === "column") return;

      restoreSnap();
      pointerId = event.pointerId;
      isDragging = false;
      suppressClick = false;
      startX = lastX = event.clientX;
      startScrollLeft = scroller.scrollLeft;
      lastTime = event.timeStamp;
      velocity = 0;
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      const deltaX = event.clientX - startX;

      if (!isDragging) {
        if (Math.abs(deltaX) < DRAG_THRESHOLD_PX) return;
        isDragging = true;
        // Captured only once it's a real drag — capturing on pointerdown
        // would retarget plain clicks to the scroller and break covers.
        scroller.setPointerCapture(event.pointerId);
        scroller.style.scrollSnapType = "none";
        scroller.dataset.dragging = "true";
      }

      const elapsed = event.timeStamp - lastTime;
      if (elapsed > 0) velocity = (event.clientX - lastX) / elapsed;
      lastX = event.clientX;
      lastTime = event.timeStamp;
      scroller.scrollLeft = startScrollLeft - deltaX;
    };

    const handlePointerEnd = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      if (!isDragging) return;

      isDragging = false;
      suppressClick = true;
      delete scroller.dataset.dragging;
      if (scroller.hasPointerCapture(event.pointerId)) {
        scroller.releasePointerCapture(event.pointerId);
      }
      if (event.timeStamp - lastTime > MOMENTUM_STALE_MS) velocity = 0;
      settleOnNearestItem();
    };

    // Releasing a drag fires a click on whatever is under the mouse —
    // swallow it so letting go doesn't open that album.
    const handleClick = (event: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    };

    // Stops the browser's native image drag ghost from hijacking the drag.
    const handleDragStart = (event: DragEvent) => event.preventDefault();

    let wheelTimeout: ReturnType<typeof setTimeout> | undefined;
    const handleWheel = (event: WheelEvent) => {
      // The portrait layout scrolls vertically already; ctrl+wheel is
      // pinch-zoom; a sideways trackpad swipe already scrolls the row.
      if (getComputedStyle(scroller).flexDirection === "column") return;
      if (event.ctrlKey) return;
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      event.preventDefault();
      if (pointerId !== null) return;

      // Cancels a pending snap restore from an earlier settle: snap must
      // stay off while the wheel writes scrollLeft, or it fights back.
      clearTimeout(restoreTimeout);
      scroller.removeEventListener("scrollend", restoreSnap);
      scroller.style.scrollSnapType = "none";
      const scale =
        event.deltaMode === 1
          ? WHEEL_LINE_PX
          : event.deltaMode === 2
            ? scroller.clientWidth
            : 1;
      scroller.scrollLeft += event.deltaY * scale;

      clearTimeout(wheelTimeout);
      wheelTimeout = setTimeout(() => {
        velocity = 0;
        settleOnNearestItem();
      }, WHEEL_SETTLE_MS);
    };

    scroller.addEventListener("pointerdown", handlePointerDown);
    scroller.addEventListener("pointermove", handlePointerMove);
    scroller.addEventListener("pointerup", handlePointerEnd);
    scroller.addEventListener("pointercancel", handlePointerEnd);
    scroller.addEventListener("click", handleClick, { capture: true });
    scroller.addEventListener("dragstart", handleDragStart);
    // Not passive: it has to preventDefault the vertical scroll it replaces.
    scroller.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      clearTimeout(wheelTimeout);
      restoreSnap();
      scroller.removeEventListener("pointerdown", handlePointerDown);
      scroller.removeEventListener("pointermove", handlePointerMove);
      scroller.removeEventListener("pointerup", handlePointerEnd);
      scroller.removeEventListener("pointercancel", handlePointerEnd);
      scroller.removeEventListener("click", handleClick, { capture: true });
      scroller.removeEventListener("dragstart", handleDragStart);
      scroller.removeEventListener("wheel", handleWheel);
    };
  }, [scrollerRef, itemRefs]);
}
