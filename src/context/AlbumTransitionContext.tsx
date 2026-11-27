import { createContext, useContext, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import type { FlipState, TextMorphState } from "../hooks/useAlbumFlip";

export type FlipDirection = "forward" | "reverse";

interface PendingFlip {
  albumId: string;
  direction: FlipDirection;
  flipState: FlipState;
  /** The album title/artist text, morphed alongside the cover. */
  titleState?: TextMorphState;
  artistState?: TextMorphState;
}

interface AlbumTransitionContextValue {
  setPendingFlip: (flip: PendingFlip) => void;
  /** Reads and clears — a stored flip can only ever be consumed once. */
  takePendingFlip: (
    albumId: string,
    direction: FlipDirection,
  ) => PendingFlip | null;
  /** Reads without clearing, for the side that doesn't know the target album id ahead of time. */
  peekPendingFlip: (direction: FlipDirection) => PendingFlip | null;
  /** Records where a page's big cover was as that page unmounts. */
  setCoverHandoff: (albumId: string, flipState: FlipState) => void;
  /**
   * Reads and clears the last handoff if it's for `albumId` and was left
   * just now (by the page being navigated away from), else null.
   */
  takeCoverHandoff: (albumId: string) => FlipState | null;
}

// A handoff only belongs to the navigation that produced it; anything
// older is from some earlier visit and mustn't animate.
const COVER_HANDOFF_MAX_AGE_MS = 1000;

interface CoverHandoff {
  albumId: string;
  flipState: FlipState;
  at: number;
}

const AlbumTransitionContext = createContext<
  AlbumTransitionContextValue | undefined
>(undefined);

/**
 * Bridges GSAP Flip state across a full route change — the grid page and
 * the album detail page are different mounted trees, so there's no single
 * render pass where a "from" and "to" element coexist the way Flip
 * normally expects. This holds the captured state in a ref (imperative,
 * transient data — never needs to trigger a re-render) so the destination
 * page can pick it up on mount. Mounted above <Outlet> in App.tsx,
 * matching AuthProvider/PlayerProvider's pattern for state that must
 * survive a route change.
 */
export function AlbumTransitionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const pendingFlipRef = useRef<PendingFlip | null>(null);
  const coverHandoffRef = useRef<CoverHandoff | null>(null);

  const value = useMemo<AlbumTransitionContextValue>(
    () => ({
      setPendingFlip: (flip) => {
        pendingFlipRef.current = flip;
      },
      takePendingFlip: (albumId, direction) => {
        const pending = pendingFlipRef.current;
        if (
          !pending ||
          pending.albumId !== albumId ||
          pending.direction !== direction
        ) {
          return null;
        }
        pendingFlipRef.current = null;
        return pending;
      },
      peekPendingFlip: (direction) => {
        const pending = pendingFlipRef.current;
        if (!pending || pending.direction !== direction) return null;
        return pending;
      },
      setCoverHandoff: (albumId, flipState) => {
        coverHandoffRef.current = { albumId, flipState, at: performance.now() };
      },
      takeCoverHandoff: (albumId) => {
        const handoff = coverHandoffRef.current;
        coverHandoffRef.current = null;
        if (
          !handoff ||
          handoff.albumId !== albumId ||
          performance.now() - handoff.at > COVER_HANDOFF_MAX_AGE_MS
        ) {
          return null;
        }
        return handoff.flipState;
      },
    }),
    [],
  );

  return (
    <AlbumTransitionContext.Provider value={value}>
      {children}
    </AlbumTransitionContext.Provider>
  );
}

export function useAlbumTransition(): AlbumTransitionContextValue {
  const context = useContext(AlbumTransitionContext);
  if (!context) {
    throw new Error(
      "useAlbumTransition must be used within an AlbumTransitionProvider",
    );
  }
  return context;
}
