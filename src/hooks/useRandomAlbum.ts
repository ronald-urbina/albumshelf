import { useState } from "react";
import { useMatch, useNavigate } from "react-router-dom";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useCoverflowOpener } from "../context/CoverflowOpenerContext";
import { useLibrary } from "./useLibrary";
import type { SavedAlbumsResponse, SpotifyAlbum } from "../lib/spotify/types";

// Draws before settling for a single/EP or the album already on screen.
// Each draw past the loaded pages costs one request.
const MAX_DRAWS = 4;

/**
 * "Surprise me": opens the page of an album picked at random from the whole
 * library, not just the pages the coverflow has loaded so far. A draw is
 * read from the cached `savedAlbums` pages when it falls inside them (their
 * flat order matches Spotify's offsets) and fetched with limit=1 otherwise.
 * Full albums are preferred, since the point is to listen to one whole.
 * Draws from whichever library is active (useLibrary), the demo included.
 */
export function useRandomAlbum() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const currentAlbumId = useMatch("/albums/:albumId")?.params.albumId;
  const getCoverflowOpener = useCoverflowOpener();
  const library = useLibrary();
  const [isPicking, setIsPicking] = useState(false);

  async function draw(): Promise<SpotifyAlbum | null> {
    const cached = queryClient.getQueryData<InfiniteData<SavedAlbumsResponse>>(
      library.savedAlbumsKey,
    );
    const loaded = cached?.pages.flatMap((page) => page.items) ?? [];
    const total =
      cached?.pages[0]?.total ?? (await library.fetchSavedAlbums(1, 0)).total;
    if (total === 0) return null;

    let fallback: SpotifyAlbum | null = null;
    for (let attempt = 0; attempt < MAX_DRAWS; attempt++) {
      const index = Math.floor(Math.random() * total);
      const album =
        loaded[index]?.album ??
        (await library.fetchSavedAlbums(1, index)).items[0]?.album;
      if (!album) continue;
      if (album.album_type === "album" && album.id !== currentAlbumId) {
        return album;
      }
      if (album.id !== currentAlbumId) fallback ??= album;
    }
    return fallback;
  }

  async function pickRandomAlbum() {
    if (isPicking || library.mode === "pending") return;
    setIsPicking(true);
    try {
      const album = await draw();
      if (!album) return;
      // On the coverflow, an album it has loaded is reached by scrolling the
      // row to it, so the pick is seen; the die keeps spinning meanwhile.
      const openFromCoverflow = getCoverflowOpener();
      if (openFromCoverflow && (await openFromCoverflow(album))) return;
      // From an album page, replace it: Back then returns to the coverflow
      // instead of stepping through every random pick.
      navigate(`/albums/${album.id}`, {
        state: { album },
        replace: currentAlbumId !== undefined,
      });
    } catch (error: unknown) {
      console.warn("[albumshelf] Could not pick a random album:", error);
    } finally {
      setIsPicking(false);
    }
  }

  return { pickRandomAlbum, isPicking };
}
