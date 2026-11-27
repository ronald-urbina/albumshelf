import gsap from "gsap";
import { Flip } from "gsap/Flip";

gsap.registerPlugin(Flip);

export type FlipState = Flip.FlipState;

const FLIP_DURATION = 0.4;
const FLIP_EASE = "power3.inOut";

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Kills any in-flight useCenterAnimation tweens on a grid item and snaps
 * it to its flat/identity transform, so a Flip capture always starts from
 * a clean rectangle rather than whatever mid-tilt/mid-scale state the
 * continuous carousel animation happened to be in. Its slot's margins are
 * static CSS (see AlbumGrid's AlbumItemPerspective), so they're left as is
 * — the capture lands exactly where the cover sits on screen.
 */
export function snapGridItemFlat(itemWrapperEl: HTMLElement) {
  gsap.killTweensOf(itemWrapperEl);
  // Forget useCenterAnimation's last-applied state so its next pass
  // re-tweens this item. Empty rather than deleted: a missing state means
  // "just mounted" there, which jumps instead of animating.
  itemWrapperEl.dataset.centerState = "";
  gsap.set(itemWrapperEl, {
    rotateY: 0,
    rotateX: 0,
    scale: 1,
    scaleY: 1,
    // useCenterAnimation's portrait peek offset.
    y: 0,
    opacity: 1,
  });
}

export function captureFlipState(el: Element): Flip.FlipState {
  return Flip.getState(el);
}

/**
 * Runs the actual Flip animation from a previously-captured state onto a
 * newly-mounted (already laid out at its final position/size) target
 * element. Wrapped so both the forward (grid -> detail) and reverse
 * (detail -> grid) call sites share identical animation config, and so
 * prefers-reduced-motion + failure handling live in exactly one place.
 */
export function runFlip(
  flipState: Flip.FlipState,
  target: Element,
  options?: Flip.FromToVars,
): gsap.core.Timeline | null {
  if (prefersReducedMotion()) return null;
  try {
    return Flip.from(flipState, {
      targets: target,
      duration: FLIP_DURATION,
      ease: FLIP_EASE,
      absolute: true,
      // Grid covers are square-cornered, the detail hero is rounded —
      // morph the corners too instead of snapping at the end.
      props: "borderRadius",
      ...options,
    });
  } catch {
    return null;
  }
}

/**
 * runFlip for a cover image whose parent draws a glow/backdrop behind it
 * (the coverflow's CoverButton, the detail and now-playing cover frames).
 * The parent is tagged data-flipping="true" for the duration, which their
 * CSS uses to hide that glow — otherwise it would already sit at the
 * destination like a shadow while the image is still flying in.
 */
export function runCoverFlip(
  flipState: Flip.FlipState,
  coverEl: HTMLElement,
  options?: Flip.FromToVars,
): gsap.core.Timeline | null {
  const frame = coverEl.parentElement;
  const timeline = runFlip(flipState, coverEl, options);
  if (frame && timeline) {
    frame.dataset.flipping = "true";
    timeline.eventCallback("onComplete", () => {
      delete frame.dataset.flipping;
    });
  }
  return timeline;
}

/** Where a text element's actual glyphs start, and at what font size. */
export interface TextMorphState {
  left: number;
  top: number;
  fontSize: number;
}

// Measures the text itself (via a Range) rather than the element's box —
// the grid's title is a full-width, centered line, the detail page's is
// left-aligned, so their boxes' corners say nothing about where the
// words actually sit.
function measureText(el: HTMLElement): TextMorphState {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rect = range.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    fontSize: parseFloat(getComputedStyle(el).fontSize),
  };
}

export function captureTextMorph(
  el: HTMLElement | null | undefined,
): TextMorphState | undefined {
  if (!el) return undefined;
  // The mobile coverflow sets its title/artist vertically; runTextMorph
  // only scales and moves, so it can't turn that into horizontal text.
  // Skip the morph there rather than fly in sideways glyphs.
  if (getComputedStyle(el).writingMode.startsWith("vertical")) return undefined;
  return measureText(el);
}

/**
 * The text counterpart to runFlip: moves `el` (already laid out at its
 * final spot) from where the captured text sat, scaling uniformly by the
 * font-size ratio. Flip's own box-to-box scaling would stretch the text
 * whenever the two boxes differ in shape (a one-line truncated title vs.
 * a wrapped multi-line one), so this pins the first glyph's corner instead.
 * Expects `el` to be a block or inline-block (inline elements ignore
 * transforms).
 */
export function runTextMorph(
  from: TextMorphState | undefined,
  el: HTMLElement | null | undefined,
): void {
  if (!from || !el || prefersReducedMotion()) return;
  // Same limitation as captureTextMorph, for landing on vertical text.
  if (getComputedStyle(el).writingMode.startsWith("vertical")) return;
  const to = measureText(el);
  const box = el.getBoundingClientRect();
  gsap.from(el, {
    x: from.left - to.left,
    y: from.top - to.top,
    scale: from.fontSize / to.fontSize,
    transformOrigin: `${to.left - box.left}px ${to.top - box.top}px`,
    duration: FLIP_DURATION,
    ease: FLIP_EASE,
    clearProps: "transform,transformOrigin",
  });
}
