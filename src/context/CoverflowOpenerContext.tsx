import { createContext, useContext, useEffect, useLayoutEffect, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import type { SpotifyAlbum } from "../lib/spotify/types";

/**
 * Opens `album` from the coverflow: scrolls to it, then runs the normal
 * cover Flip into its page. Resolves false when the album isn't in the
 * row (not loaded yet, or hidden by the type filter), so the caller can
 * navigate directly instead.
 */
export type CoverflowOpener = (album: SpotifyAlbum) => Promise<boolean>;

const CoverflowOpenerContext = createContext<
  RefObject<CoverflowOpener | null> | undefined
>(undefined);

/**
 * Lets the coverflow hand the header's random pick a way to open albums
 * through the row, so the user sees it travel to the pick first. A ref,
 * not state: the header never renders differently because of it.
 */
export function CoverflowOpenerProvider({ children }: { children: ReactNode }) {
  const openerRef = useRef<CoverflowOpener | null>(null);
  return (
    <CoverflowOpenerContext.Provider value={openerRef}>
      {children}
    </CoverflowOpenerContext.Provider>
  );
}

function useOpenerRef(): RefObject<CoverflowOpener | null> {
  const context = useContext(CoverflowOpenerContext);
  if (!context) {
    throw new Error(
      "Coverflow opener hooks must be used within a CoverflowOpenerProvider",
    );
  }
  return context;
}

/** The mounted coverflow's opener, read at call time; null off the coverflow. */
export function useCoverflowOpener(): () => CoverflowOpener | null {
  const openerRef = useOpenerRef();
  return () => openerRef.current;
}

/** Registers `opener` while the coverflow is mounted. */
export function useRegisterCoverflowOpener(opener: CoverflowOpener) {
  const openerRef = useOpenerRef();
  // Read through a ref so a new function each render doesn't re-register.
  const latestRef = useRef(opener);
  useLayoutEffect(() => {
    latestRef.current = opener;
  });

  useEffect(() => {
    openerRef.current = (album) => latestRef.current(album);
    return () => {
      openerRef.current = null;
    };
  }, [openerRef]);
}
