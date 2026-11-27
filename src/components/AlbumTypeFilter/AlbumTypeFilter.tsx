import styled from "styled-components";
import { useSearchParams } from "react-router-dom";
import type { SpotifyAlbum } from "../../lib/spotify/types";

export type AlbumTypeFilterValue = "albums" | "singles";

const FILTER_PARAM = "type";

// `null` is "All", the default: no ?type= param at all.
const OPTIONS: { value: AlbumTypeFilterValue | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "albums", label: "Albums" },
  { value: "singles", label: "Singles and EPs" },
];

/**
 * The active filter lives in the URL (?type=albums|singles) rather than in
 * React state, so the Header (which renders it) and AlbumViewPage (which
 * applies it) share it without a context, and it survives a reload or a
 * round trip to an album's detail page.
 */
export function useAlbumTypeFilter(): AlbumTypeFilterValue | null {
  const [searchParams] = useSearchParams();
  const value = searchParams.get(FILTER_PARAM);
  return value !== null && OPTIONS.some((option) => option.value === value)
    ? (value as AlbumTypeFilterValue)
    : null;
}

// Spotify has no separate "EP" type: EPs come back as album_type "single".
// Compilations are grouped with albums.
export function matchesAlbumTypeFilter(
  album: SpotifyAlbum,
  filter: AlbumTypeFilterValue | null,
): boolean {
  if (filter === null) return true;
  const isSingle = album.album_type === "single";
  return filter === "singles" ? isSingle : !isSingle;
}

// All options share one thin outlined pill; the selected one becomes a
// solid white pill with dark text, its label bold.
const Group = styled.div`
  display: inline-flex;
  padding: 0.25rem;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: ${({ theme }) => theme.radius.pill};
`;

const Tab = styled.button`
  padding: 0.5rem 1rem;
  border: none;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: transparent;
  color: ${({ theme }) => theme.color.text};
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: 400;
  line-height: 1;
  white-space: nowrap;
  transition:
    background 0.2s ease,
    color 0.2s ease;

  &:hover:not([aria-pressed="true"]) {
    color: ${({ theme }) => theme.color.textMuted};
  }

  &[aria-pressed="true"] {
    background: ${({ theme }) => theme.color.text};
    color: ${({ theme }) => theme.color.background};
    font-weight: 700;
  }
`;

/** Exactly one tab is always active; "All" (no param) is the default. */
export function AlbumTypeFilter() {
  const filter = useAlbumTypeFilter();
  const [, setSearchParams] = useSearchParams();

  function select(value: AlbumTypeFilterValue | null) {
    if (value === filter) return;
    setSearchParams(
      (params) => {
        if (value === null) params.delete(FILTER_PARAM);
        else params.set(FILTER_PARAM, value);
        return params;
      },
      { replace: true },
    );
  }

  return (
    <Group role="group" aria-label="Filter by release type">
      {OPTIONS.map((option) => (
        <Tab
          key={option.value ?? "all"}
          type="button"
          aria-pressed={filter === option.value}
          onClick={() => select(option.value)}
        >
          {option.label}
        </Tab>
      ))}
    </Group>
  );
}
