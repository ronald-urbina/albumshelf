import type { MouseEvent } from 'react'
import styled from 'styled-components'
import { SpotifyIcon } from '../Player/icons'

// How long the desktop app gets to take focus before we assume it isn't
// installed. Short enough to stay inside the click's transient user
// activation (~5s in Chrome/Firefox), so the fallback tab isn't blocked as
// a popup.
const APP_LAUNCH_TIMEOUT_MS = 1200

// An open.spotify.com link. On phones it's a universal link, so it opens
// the Spotify app when it's installed and the web player when it isn't;
// a spotify: URI there would show an error without the app. On desktop
// that link always opens the web player, so with a `uri` it tries the
// desktop app first (see openInApp).
// Prominent (filled green) when this browser can't play the album, so
// it reads as the main way to listen; an outline otherwise.
const StyledLink = styled.a<{ $prominent: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  border: 1px solid
    ${({ theme, $prominent }) => ($prominent ? theme.color.accent : theme.color.glassBorder)};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme, $prominent }) => ($prominent ? theme.color.accent : 'transparent')};
  color: ${({ theme, $prominent }) => ($prominent ? theme.color.background : theme.color.text)};
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  transition:
    transform 0.15s ease,
    background-color 0.15s ease;

  &:hover {
    transform: scale(1.03);
    background: ${({ theme, $prominent }) =>
      $prominent ? theme.color.accentHover : theme.color.glass};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.color.accent};
    outline-offset: 2px;
  }
`

// Navigates to the spotify: URI; if the window never loses focus (the app
// would take it, as would the browser's "Open Spotify?" prompt), nothing
// handled the URI, so the web player opens in a new tab instead.
function openInApp(uri: string, webUrl: string) {
  let handled = false
  const markHandled = () => {
    handled = true
  }
  window.addEventListener('blur', markHandled, { once: true })
  document.addEventListener('visibilitychange', markHandled, { once: true })
  window.location.href = uri
  window.setTimeout(() => {
    window.removeEventListener('blur', markHandled)
    document.removeEventListener('visibilitychange', markHandled)
    if (!handled && document.hasFocus()) {
      window.open(webUrl, '_blank', 'noopener,noreferrer')
    }
  }, APP_LAUNCH_TIMEOUT_MS)
}

interface OpenInSpotifyLinkProps {
  href: string
  /** spotify: URI, used to open the desktop app (see openInApp). */
  uri?: string
  prominent?: boolean
  className?: string
}

export function OpenInSpotifyLink({ href, uri, prominent = false, className }: OpenInSpotifyLinkProps) {
  // Only on a mouse/trackpad device; touch devices keep the universal link.
  // Modified clicks (new tab, etc.) keep the plain link too.
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!uri || !window.matchMedia('(pointer: fine)').matches) return
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    openInApp(uri, href)
  }

  return (
    <StyledLink
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      $prominent={prominent}
      className={className}
    >
      <SpotifyIcon />
      Open in Spotify
    </StyledLink>
  )
}
