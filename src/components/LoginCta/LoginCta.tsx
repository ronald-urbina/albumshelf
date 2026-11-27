import { useEffect, useState } from 'react'
import styled, { css } from 'styled-components'
import { Link, useLocation } from 'react-router-dom'
import { redirectToSpotifyLogin } from '../../lib/spotify/auth'
import { getCustomClientId } from '../../lib/spotify/clientId'

// The one way into your own library: a green pill that links to /connect
// to set up your own Spotify app, or goes straight to Spotify's login once
// a Client ID of yours is saved. Used by the home's intro, the header and
// the info dialog. " with Spotify" is in a span so tight spots (the
// mobile header) can drop it.
const pill = css`
  display: inline-flex;
  align-items: center;
  height: 40px;
  padding: 0 ${({ theme }) => theme.space.md};
  border: none;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.accent};
  color: #000000;
  font-family: inherit;
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.15s ease;

  &:hover {
    background: ${({ theme }) => theme.color.accentHover};
    transform: scale(1.03);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.color.text};
    outline-offset: 2px;
  }
`

const PillLink = styled(Link)`
  ${pill}
`

const PillButton = styled.button`
  ${pill}
`

export function LoginCta({ className }: { className?: string }) {
  const { pathname } = useLocation()
  // Read after mount (no localStorage in the prerender) and on each route,
  // since /connect can save or forget one.
  const [savedClientId, setSavedClientId] = useState<string | null>(null)
  useEffect(() => {
    setSavedClientId(getCustomClientId())
  }, [pathname])

  const label = (
    <>
      Log in<span>&nbsp;with Spotify</span>
    </>
  )
  return savedClientId ? (
    <PillButton
      type="button"
      className={className}
      onClick={() => void redirectToSpotifyLogin()}
    >
      {label}
    </PillButton>
  ) : (
    <PillLink to="/connect" className={className}>
      {label}
    </PillLink>
  )
}
