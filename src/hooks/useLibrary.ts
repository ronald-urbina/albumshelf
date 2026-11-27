import { useAuth } from "../context/AuthContext";
import {
  fetchDemoAlbum,
  fetchDemoAlbumTracks,
  fetchDemoArtist,
  fetchDemoSavedAlbums,
} from "../lib/demo/demoLibrary";
import {
  fetchAlbum,
  fetchAlbumTracks,
  fetchArtist,
  fetchSavedAlbums,
} from "../lib/spotify/client";
import type {
  AlbumTracksResponse,
  SavedAlbumsResponse,
  SpotifyAlbum,
  SpotifyArtistDetails,
} from "../lib/spotify/types";

/**
 * Where the albums come from: the user's Spotify library, or the bundled
 * demo when nobody is logged in. "pending" only on the first render (and
 * the prerender), before the stored session has been checked.
 */
export type LibraryMode = "pending" | "spotify" | "demo";

export interface LibrarySource {
  mode: LibraryMode;
  savedAlbumsKey: readonly unknown[];
  albumKey: (albumId: string) => readonly unknown[];
  tracksKey: (albumId: string) => readonly unknown[];
  artistKey: (artistId: string) => readonly unknown[];
  fetchSavedAlbums: (limit: number, offset: number) => Promise<SavedAlbumsResponse>;
  fetchAlbum: (albumId: string) => Promise<SpotifyAlbum>;
  fetchAlbumTracks: (albumId: string) => Promise<AlbumTracksResponse>;
  fetchArtist: (artistId: string) => Promise<SpotifyArtistDetails>;
}

// The Spotify keys are the ones the app always used, so the coverflow
// cache persisted to IndexedDB stays valid. The demo's are prefixed: they
// never mix with a real library and aren't persisted (shouldPersistQuery
// only keeps keys starting with "savedAlbums").
const SPOTIFY = {
  savedAlbumsKey: ["savedAlbums"],
  albumKey: (albumId: string) => ["album", albumId],
  tracksKey: (albumId: string) => ["albumTracks", albumId],
  artistKey: (artistId: string) => ["artist", artistId],
  fetchSavedAlbums,
  fetchAlbum,
  fetchAlbumTracks,
  fetchArtist,
};

const DEMO = {
  savedAlbumsKey: ["demo", "savedAlbums"],
  albumKey: (albumId: string) => ["demo", "album", albumId],
  tracksKey: (albumId: string) => ["demo", "albumTracks", albumId],
  artistKey: (artistId: string) => ["demo", "artist", artistId],
  fetchSavedAlbums: fetchDemoSavedAlbums,
  fetchAlbum: fetchDemoAlbum,
  fetchAlbumTracks: fetchDemoAlbumTracks,
  fetchArtist: fetchDemoArtist,
};

export function useLibrary(): LibrarySource {
  const { isAuthenticated, isLoading, hasStoredSession } = useAuth();
  // A stored session counts as Spotify while /me is still in flight, so a
  // reload shows the persisted library right away instead of a demo flash.
  const mode: LibraryMode = isAuthenticated
    ? "spotify"
    : isLoading
      ? hasStoredSession
        ? "spotify"
        : "pending"
      : "demo";
  return { mode, ...(mode === "demo" ? DEMO : SPOTIFY) };
}
