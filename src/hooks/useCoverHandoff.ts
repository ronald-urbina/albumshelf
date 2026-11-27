import { useLayoutEffect, useRef } from "react";
import { useAlbumTransition } from "../context/AlbumTransitionContext";
import { captureFlipState, runCoverFlip } from "./useAlbumFlip";

/**
 * Shares one big cover between the album detail and now-playing pages:
 * when you go from one to the other for the same album, the cover flies
 * from where it was to where it lands (GSAP Flip, same as grid <-> detail).
 *
 * The leaving page records its cover's position as it unmounts — a layout
 * effect cleanup still runs before React detaches the DOM, so it's
 * measurable — and the arriving page plays the Flip from it once its own
 * cover is laid out (`ready`). Pass `skip` when another transition already
 * animated the cover in (e.g. the grid's forward Flip).
 */
export function useCoverHandoff(
  albumId: string | null | undefined,
  coverRef: React.RefObject<HTMLImageElement | null>,
  ready: boolean,
  skip?: () => boolean,
) {
  const { setCoverHandoff, takeCoverHandoff } = useAlbumTransition();

  const albumIdRef = useRef(albumId);
  albumIdRef.current = albumId;

  useLayoutEffect(() => {
    if (!albumId || !ready || !coverRef.current) return;
    const flipState = takeCoverHandoff(albumId);
    if (!flipState || skip?.()) return;
    runCoverFlip(flipState, coverRef.current, { absolute: false, scale: true });
    // Only when the album/cover changes — not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [albumId, ready]);

  useLayoutEffect(
    () => () => {
      // Read at unmount on purpose: whatever cover is on screen right now.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const coverEl = coverRef.current;
      const id = albumIdRef.current;
      if (coverEl && id) setCoverHandoff(id, captureFlipState(coverEl));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
}
