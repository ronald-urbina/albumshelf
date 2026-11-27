import styled from 'styled-components'

// Rounded-square icon tile, no outline (the tile's fill carries it): the
// header's about, avatar and random buttons, and BackButton.
// Icon-only, so callers give it an aria-label.
export const SquircleButton = styled.button`
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  padding: 0;
  border: none;
  border-radius: 1rem;
  background: ${({ theme }) => theme.color.surfaceRaised};
  color: ${({ theme }) => theme.color.text};
  overflow: hidden;
  transition:
    transform 0.15s ease,
    background-color 0.15s ease;

  &:hover {
    transform: scale(1.05);
    background: ${({ theme }) => theme.color.surfaceHover};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.color.accent};
    outline-offset: 2px;
  }
`
