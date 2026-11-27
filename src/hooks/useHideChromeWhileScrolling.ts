import { useEffect } from "react";
import { theme } from "../styles/theme";

// How long after the row stops before the header and player come back.
const SHOW_AGAIN_MS = 1500;

/**
 * Phones held sideways: the header and the bottom chrome (player bar, the
 * home's credits) slide away while the coverflow scrolls, since there's
 * barely any height, and come back once it has been still for a moment —
 * so the die, info and login are never gone for long.
 *
 * Works through an attribute on App's shell (data-chrome-scrolling) that
 * the header, player and credits style; they live outside this tree. They
 * only move (transform), so the insets and the row's layout stay put.
 */
export function useHideChromeWhileScrolling(
  scrollerRef: React.RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    const scroller = scrollerRef.current;
    const shell = scroller?.closest<HTMLElement>("[data-chrome-overlay]");
    if (!scroller || !shell) return;

    const sideways = window.matchMedia(theme.query.shortLandscape);
    let showTimer = 0;
    // Ignores the first scroll after mount: the load-time snap (or the
    // return from an album page) isn't the user scrolling.
    let armed = false;
    const armTimer = window.setTimeout(() => {
      armed = true;
    }, 500);

    const show = () => {
      delete shell.dataset.chromeScrolling;
    };
    const handleScroll = () => {
      if (!armed || !sideways.matches) return;
      shell.dataset.chromeScrolling = "true";
      window.clearTimeout(showTimer);
      showTimer = window.setTimeout(show, SHOW_AGAIN_MS);
    };

    scroller.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.clearTimeout(armTimer);
      window.clearTimeout(showTimer);
      scroller.removeEventListener("scroll", handleScroll);
      show();
    };
  }, [scrollerRef]);
}
