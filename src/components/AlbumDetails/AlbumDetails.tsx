import styled from "styled-components";
import type { SpotifyAlbum } from "../../lib/spotify/types";

// Hidden (slid up + faded out) by default; [data-focused="true"] is set on
// the ancestor AlbumItemWrapper by useCenterAnimation, so the title/artist
// only slide down into view for the currently centered/selected album.
const StyledDetails = styled.details`
  color: ${({ theme }) => theme.color.text};
  text-align: center;
  opacity: 0;
  transform: translateY(-8px);
  transition:
    opacity 0.25s ease-out,
    transform 0.25s ease-out;
  pointer-events: none;

  [data-focused="true"] & {
    opacity: 1;
    transform: translateY(0);
    pointer-events: auto;
  }

  // Mobile: one vertical line ("Title • Artist") running down the right
  // side of the cover, in the item's right padding (see AlbumGrid's
  // AlbumItemPerspective). Slides in from the cover instead of from above.
  @media ${({ theme }) => theme.query.mobile} {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(100% + ${({ theme }) => theme.space.sm});
    display: flex;
    align-items: center;
    justify-content: center;
    writing-mode: vertical-rl;
    transform: translateX(-8px);

    [data-focused="true"] & {
      transform: translateX(0);
    }
  }

  summary {
    list-style: none;
    cursor: pointer;

    &::-webkit-details-marker {
      display: none;
    }

    @media ${({ theme }) => theme.query.mobile} {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      max-block-size: 100%;
      max-inline-size: 100%;
      overflow: hidden;
    }
  }
`;

const Title = styled.h3`
  min-inline-size: 0;
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

// The centered dot between title and artist; only in the mobile one-liner.
const Separator = styled.span`
  display: none;
  flex-shrink: 0;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};

  @media ${({ theme }) => theme.query.mobile} {
    display: inline;
  }
`;

const ArtistName = styled.p`
  min-inline-size: 0;
  font-size: ${({ theme }) => theme.font.size.xs};
  color: ${({ theme }) => theme.color.textMuted};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media ${({ theme }) => theme.query.mobile} {
    font-size: ${({ theme }) => theme.font.size.sm};
  }
`;

interface AlbumDetailsProps {
  album: SpotifyAlbum;
  expanded?: boolean;
}

export function AlbumDetails({ album, expanded = false }: AlbumDetailsProps) {
  const artistNames = album.artists.map((artist) => artist.name).join(", ");
  return (
    <StyledDetails open={expanded}>
      <summary>
        <Title data-morph="title">{album.name}</Title>
        <Separator aria-hidden="true">•</Separator>
        <ArtistName data-morph="artist">{artistNames}</ArtistName>
      </summary>
    </StyledDetails>
  );
}
