import { useEffect, useState } from "react";

// How many slots past the edge of the viewport stay mounted on each side,
// so a fast fling reaches already-rendered covers instead of empty slots.
const DEFAULT_OVERSCAN = 3;
// Before the first measurement there's no stride to work from; mount this
// many on each side of the initial index so the first paint isn't empty.
const INITIAL_HALF = 8;

export interface VisibleRange {
  start: number;
  end: number;
}

interface VisibleRangeOptions {
  scrollerRef: React.RefObject<HTMLElement | null>;
  /** The always-mounted slot at this index (light placeholder or real item). */
  getSlot: (index: number) => HTMLElement | undefined;
  count: number;
  /** Index the first render should be centered on (e.g. a reverse Flip target). */
  initialIndex?: number;
  overscan?: number;
}

function clampRange(start: number, end: number, count: number): VisibleRange {
  return {
    start: Math.max(0, start),
    end: Math.min(count - 1, end),
  };
}

/**
 * Windowing for the coverflow: works out which slots are on (or near)
 * screen so only those mount the real album — image, bezels, 3D layers
 * and tweens. Every slot is the same size, so this is plain arithmetic
 * from the scroll position (one rect read per frame) rather than measuring
 * every item. Slots carry no transforms, so their offsets are exact even
 * while the items inside them are mid-tilt.
 */
export function useVisibleRange({
  scrollerRef,
  getSlot,
  count,
  initialIndex = 0,
  overscan = DEFAULT_OVERSCAN,
}: VisibleRangeOptions): VisibleRange {
  const [range, setRange] = useState(() =>
    clampRange(initialIndex - INITIAL_HALF, initialIndex + INITIAL_HALF, count),
  );

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const update = () => {
      const first = getSlot(0);
      if (!first) return;
      const second = getSlot(1);
      const isHorizontal =
        getComputedStyle(scroller).flexDirection !== "column";
      // Distance between consecutive slots, gap and negative margins included.
      const stride = second
        ? isHorizontal
          ? second.offsetLeft - first.offsetLeft
          : second.offsetTop - first.offsetTop
        : 1;
      if (stride <= 0) return;

      const rect = scroller.getBoundingClientRect();
      const firstRect = first.getBoundingClientRect();
      const viewport = isHorizontal ? rect.width : rect.height;
      const offset = isHorizontal
        ? rect.left + rect.width / 2 - (firstRect.left + firstRect.width / 2)
        : rect.top + rect.height / 2 - (firstRect.top + firstRect.height / 2);
      const center = Math.round(offset / stride);
      const half = Math.ceil(viewport / stride / 2) + overscan;

      const next = clampRange(center - half, center + half, count);
      setRange((prev) =>
        prev.start === next.start && prev.end === next.end ? prev : next,
      );
    };

    let frame = 0;
    const scheduleUpdate = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };

    update();
    scroller.addEventListener("scroll", scheduleUpdate, { passive: true });
    const resizeObserver = new ResizeObserver(scheduleUpdate);
    resizeObserver.observe(scroller);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", scheduleUpdate);
      resizeObserver.disconnect();
    };
  }, [scrollerRef, getSlot, count, overscan]);

  return range;
}
