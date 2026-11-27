import { SPOTIFY_API_BASE_URL } from "./config";
import { refreshTokens } from "./auth";
import { clearTokens, isTokenExpired, loadTokens } from "./tokenStorage";
import type {
  AlbumTracksResponse,
  SavedAlbumsResponse,
  SpotifyAlbum,
  SpotifyArtistDetails,
  SpotifyDevice,
  SpotifyPlaybackState,
  SpotifyUserProfile,
} from "./types";

/** A Web API response that wasn't ok; `status` lets the UI tell 403 apart. */
export class SpotifyApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Spotify API request failed: ${status}`);
    this.name = "SpotifyApiError";
    this.status = status;
  }
}

export async function getValidAccessToken(): Promise<string | null> {
  const tokens = loadTokens();
  if (!tokens) return null;

  if (!isTokenExpired(tokens)) {
    return tokens.accessToken;
  }

  if (!tokens.refreshToken) {
    clearTokens();
    return null;
  }

  try {
    const refreshed = await refreshTokens(tokens.refreshToken);
    return refreshed.accessToken;
  } catch {
    clearTokens();
    return null;
  }
}

interface SpotifyRequestInit {
  method: string;
  body?: unknown;
}

async function spotifyFetch<T>(
  path: string,
  init?: SpotifyRequestInit,
): Promise<T> {
  const accessToken = await getValidAccessToken();
  if (!accessToken) {
    throw new Error("Not authenticated with Spotify");
  }

  const response = await fetch(`${SPOTIFY_API_BASE_URL}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body !== undefined && { "Content-Type": "application/json" }),
    },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

  if (!response.ok) {
    throw new SpotifyApiError(response.status);
  }

  // Player endpoints answer with an empty body (202/204).
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export function fetchSavedAlbums(
  limit = 50,
  offset = 0,
): Promise<SavedAlbumsResponse> {
  return spotifyFetch<SavedAlbumsResponse>(
    `/me/albums?limit=${limit}&offset=${offset}`,
  );
}

export function fetchAlbum(albumId: string): Promise<SpotifyAlbum> {
  return spotifyFetch<SpotifyAlbum>(`/albums/${albumId}`);
}

// One at a time: the batch GET /artists is gone for Development Mode apps.
export function fetchArtist(artistId: string): Promise<SpotifyArtistDetails> {
  return spotifyFetch<SpotifyArtistDetails>(`/artists/${artistId}`);
}

// The endpoint caps a page at 50, and double albums and deluxe editions
// often go past that, so it follows the pages until it has them all.
export async function fetchAlbumTracks(
  albumId: string,
): Promise<AlbumTracksResponse> {
  const pageSize = 50;
  const items: AlbumTracksResponse["items"] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await spotifyFetch<AlbumTracksResponse>(
      `/albums/${albumId}/tracks?limit=${pageSize}&offset=${offset}`,
    );
    items.push(...page.items);
    if (!page.next || page.items.length === 0) break;
  }
  return { items, next: null };
}

// /me/library/contains replaced /me/tracks/contains (removed Feb 2026). It
// takes URIs, not ids, and at most 40 per call — album track lists can be
// longer (fetchAlbumTracks returns them whole), so they're split into chunks.
const LIBRARY_CONTAINS_MAX_URIS = 40;

export async function fetchTracksContains(
  trackIds: string[],
): Promise<boolean[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < trackIds.length; i += LIBRARY_CONTAINS_MAX_URIS) {
    chunks.push(trackIds.slice(i, i + LIBRARY_CONTAINS_MAX_URIS));
  }
  const results = await Promise.all(
    chunks.map((chunk) =>
      spotifyFetch<boolean[]>(
        `/me/library/contains?uris=${chunk
          .map((id) => encodeURIComponent(`spotify:track:${id}`))
          .join(",")}`,
      ),
    ),
  );
  return results.flat();
}

export function fetchCurrentUser(): Promise<SpotifyUserProfile> {
  return spotifyFetch<SpotifyUserProfile>("/me");
}

// Plays the whole album as the context, starting at the given track, so
// Spotify's own queue carries on through the rest of the album.
export function startAlbumPlayback(
  deviceId: string,
  albumUri: string,
  trackUri: string,
): Promise<void> {
  return spotifyFetch<void>(
    `/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
    {
      method: "PUT",
      body: { context_uri: albumUri, offset: { uri: trackUri } },
    },
  );
}

// /me/library replaced the per-type save/remove endpoints (Feb 2026); it
// takes URIs (max 40) and needs the user-library-modify scope. Tokens
// issued before that scope was added get a 403 until the user logs in again.
export function setTrackSaved(trackId: string, saved: boolean): Promise<void> {
  const uri = encodeURIComponent(`spotify:track:${trackId}`);
  return spotifyFetch<void>(`/me/library?uris=${uri}`, {
    method: saved ? "PUT" : "DELETE",
  });
}

// --- Spotify Connect: whatever device is currently active -------------------
// Without a device_id these act on the user's active device, wherever it is
// (phone, desktop app, speaker…). Commands need Premium; reading doesn't.

/** Undefined when nothing is active (Spotify answers 204, no body). */
export function fetchPlaybackState(): Promise<SpotifyPlaybackState | undefined> {
  return spotifyFetch<SpotifyPlaybackState | undefined>("/me/player");
}

/**
 * Every Connect device Spotify can reach right now, active or not. Unlike
 * /me/player, it includes the Spotify app open on this phone before it has
 * played anything, which is how a phone (no Web Playback SDK) gets to play.
 */
export async function fetchDevices(): Promise<SpotifyDevice[]> {
  const response = await spotifyFetch<{ devices: SpotifyDevice[] } | undefined>(
    "/me/player/devices",
  );
  return response?.devices ?? [];
}

/** Moves playback to `deviceId` (e.g. this browser's SDK device). */
export function transferPlayback(deviceId: string, play: boolean): Promise<void> {
  return spotifyFetch<void>("/me/player", {
    method: "PUT",
    body: { device_ids: [deviceId], play },
  });
}

export function resumeActiveDevice(): Promise<void> {
  return spotifyFetch<void>("/me/player/play", { method: "PUT" });
}

export function pauseActiveDevice(): Promise<void> {
  return spotifyFetch<void>("/me/player/pause", { method: "PUT" });
}

export function skipActiveDevice(direction: "next" | "previous"): Promise<void> {
  return spotifyFetch<void>(`/me/player/${direction}`, { method: "POST" });
}

export function seekActiveDevice(positionMs: number): Promise<void> {
  return spotifyFetch<void>(
    `/me/player/seek?position_ms=${Math.round(positionMs)}`,
    { method: "PUT" },
  );
}

export function setActiveDeviceVolume(volumePercent: number): Promise<void> {
  return spotifyFetch<void>(
    `/me/player/volume?volume_percent=${Math.round(volumePercent)}`,
    { method: "PUT" },
  );
}
