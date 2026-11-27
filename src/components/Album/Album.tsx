import { memo } from "react";
import styled from "styled-components";
import { AlbumDetails } from "../AlbumDetails";
import type { SpotifyAlbum, SpotifyImage } from "../../lib/spotify/types";

const StyledAlbum = styled.article`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
  height: 100%;
  transform-style: preserve-3d;

  // Mobile: AlbumDetails is positioned against this, beside the cover.
  @media ${({ theme }) => theme.query.mobile} {
    position: relative;
  }
`;

const CoverButton = styled.button`
  display: block;
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  border: none;
  padding: 0;
  background: ${({ theme }) => theme.color.surfaceHover};
  transform-style: preserve-3d;

  // A blurred, scaled-up copy of the cover art sitting behind the sharp
  // CoverImage — a soft glow/backdrop that only shows up once this item
  // is the focused/selected one (gated on the same [data-focused="true"]
  // ancestor attribute AlbumDetails uses). Hidden via opacity rather than
  // display so it can transition in smoothly instead of popping. The image
  // and blur only apply while focused: an opacity-0 blur layer on every
  // mounted item still costs the GPU a filtered texture each.
  &::before {
    content: "";
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: center;
    transform: scale(1.5);
    opacity: 0;
    transition: opacity 0.25s ease-out;
    z-index: -1;
    pointer-events: none;
  }

  [data-focused="true"] &::before {
    background-image: var(--glow-bg-url);
    filter: blur(24px);
    opacity: 0.3;
  }

  // While the cover image is Flip-animating back in from the detail page,
  // the button's own fill, glow and bezels stay hidden — otherwise they'd
  // already sit at the destination as a box/shadow the image flies onto.
  &[data-flipping="true"] {
    background: transparent;
  }

  &[data-flipping="true"]::before {
    opacity: 0;
    transition: none;
  }

  &[data-flipping="true"] > [aria-hidden="true"] {
    visibility: hidden;
  }
`;

// Two thin panels standing perpendicular to the cover's front face, each
// hinged to one edge — the physical left/right sides of the album, like
// the visible thickness of a real record sleeve. Face-on both are edge-on
// to the camera and invisible; items now rotate in either direction
// depending on which side of the focused item they're on (see
// useCenterAnimation's `sign`), so whichever edge is actually receding
// away from the viewer is the one that swings into view — having both
// sides present means the correct one always shows up regardless of
// rotation direction, instead of only ever covering one case.
const BEZEL_DEPTH_PX = 8;

// Uses the cover art itself as the bezel's background, so the side reads
// as a continuation of the album cover rather than a flat shaded panel.
// The smallest Spotify size (64px), stretched across the full cover height,
// is already soft enough to read as blurred, so it skips the blur filter
// that used to cost two filtered layers per item.
// The URL is passed in via a --bezel-bg-url CSS custom property (set as
// an inline style on the element, see Album below) rather than
// interpolated into this styled-components template — that keeps the
// per-album URL out of the generated stylesheet/class entirely, so it
// only ever shows up as this one element's own inline style value.
const CoverBezel = styled.div`
  position: absolute;
  top: 0;
  width: ${BEZEL_DEPTH_PX}px;
  height: 100%;
  overflow: hidden;

  &::before {
    content: "";
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background-image: var(--bezel-bg-url);
    background-size: cover;
    background-position: 0 0;
    filter: brightness(1.4);
    transform: scale(1.5);
    z-index: -1; /* Pushes the background behind text */
  }

  @media ${({ theme }) => theme.query.mobile} {
    top: auto;
    left: 0;
    width: 100%;
    height: ${BEZEL_DEPTH_PX}px;
  }
`;

const CoverBezelLeft = styled(CoverBezel)`
  left: 0;
  transform-origin: top left;
  transform: rotateY(90deg);
  /* top-left | top-right | bottom-right | bottom-left */
  border-radius: 0 0.25rem 0.25rem 0;

  @media ${({ theme }) => theme.query.mobile} {
    display: none;
  }
`;

const CoverBezelRight = styled(CoverBezel)`
  right: 0;
  transform-origin: top right;
  transform: rotateY(-90deg);
  background-position: 100%;
  /* top-left | top-right | bottom-right | bottom-left */
  border-radius: 0.25rem 0 0 0.25rem;

  @media ${({ theme }) => theme.query.mobile} {
    /* top-left | top-right | bottom-right | bottom-left */
    border-radius: 0 0 0.25rem 0.25rem;
    top: 0;
    transform-origin: center top;
    transform: rotateX(-90deg);
  }
`;

const CoverImage = styled.img`
  position: relative;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: translateZ(0);
`;

// Spotify lists sizes largest first (640, 300, 64); the blurred layers
// only need a small one.
const GLOW_MIN_WIDTH = 300;

function smallestImage(images: SpotifyImage[], minWidth = 0) {
  const sized = images.filter((image) => (image.width ?? 0) >= minWidth);
  return sized[sized.length - 1] ?? images[0];
}

function toSrcSet(images: SpotifyImage[]) {
  return images
    .filter((image) => image.width)
    .map((image) => `${image.url} ${image.width}w`)
    .join(", ");
}

interface AlbumProps {
  album: SpotifyAlbum;
  index: number;
  onSelect: (album: SpotifyAlbum, coverEl: HTMLImageElement | null) => void;
  /** The cover's rendered width per layout, for picking from srcSet. */
  sizes?: string;
}

export const Album = memo(function Album({ album, onSelect, sizes }: AlbumProps) {
  const cover = album.images[0];
  const bezelImage = smallestImage(album.images);
  const glowImage = smallestImage(album.images, GLOW_MIN_WIDTH);

  return (
    <StyledAlbum
      aria-label={`${album.name} by ${album.artists.map((a) => a.name).join(", ")}`}
    >
      <CoverButton
        type="button"
        onClick={(event) =>
          onSelect(
            album,
            event.currentTarget.querySelector<HTMLImageElement>("img"),
          )
        }
        style={
          cover
            ? ({
                "--bezel-bg-url": `url(${bezelImage.url})`,
                "--glow-bg-url": `url(${glowImage.url})`,
              } as React.CSSProperties)
            : undefined
        }
      >
        {cover && (
          <>
            <CoverBezelLeft aria-hidden="true" />
            <CoverBezelRight aria-hidden="true" />
            <CoverImage
              src={cover.url}
              srcSet={toSrcSet(album.images) || undefined}
              sizes={sizes}
              width={cover.width ?? undefined}
              height={cover.height ?? undefined}
              alt=""
              loading="lazy"
              decoding="async"
              data-flip-id={album.id}
            />
          </>
        )}
      </CoverButton>
      <AlbumDetails album={album} />
    </StyledAlbum>
  );
});
