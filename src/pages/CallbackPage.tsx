import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import styled from 'styled-components'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { exchangeCodeForTokens, SpotifyAuthError } from '../lib/spotify/auth'
import { getClientId, getCustomClientId } from '../lib/spotify/clientId'
import { SpotifyApiError } from '../lib/spotify/client'
import { useAuth } from '../context/AuthContext'

const Wrapper = styled.main`
  min-height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.space.lg};
  padding: ${({ theme }) => theme.space.lg};
  text-align: center;
`

const Message = styled.p`
  max-width: 520px;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.md};
`

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: ${({ theme }) => theme.space.md};

  a {
    color: ${({ theme }) => theme.color.text};
    font-size: ${({ theme }) => theme.font.size.sm};
    font-weight: 700;
  }
`

interface Failure {
  message: string
  /** Offer the connect page (bring your own Client ID). */
  suggestConnect: boolean
}

// Turns what Spotify answered into something the user can act on. The
// common failures after a login are about the app, not the account: a
// Client ID Spotify doesn't know, or an account missing from the app's
// Development Mode allowlist (a 403 on the first API call).
function describeFailure(error: unknown): Failure {
  const isOwnApp = getCustomClientId() !== null

  if (error instanceof SpotifyAuthError && error.code === 'invalid_client') {
    return {
      message:
        "Spotify didn't accept this Client ID. Copy it again from your app's Basic Information in the Spotify Developer Dashboard.",
      suggestConnect: true,
    }
  }
  if (error instanceof SpotifyAuthError && error.code === 'invalid_grant') {
    return {
      message: 'This login link has expired or was already used. Please log in again.',
      suggestConnect: false,
    }
  }
  if (error instanceof SpotifyApiError && error.status === 403) {
    return isOwnApp
      ? {
          message:
            // The app's owner needs no allowlisting, so a 403 here is
            // usually another account (allowlist it) or no Premium.
            "Spotify refused access through your app. Make sure you logged in with the same Spotify account that created the app. To use a different account, add its email under User Management in the app's settings on the Spotify Developer Dashboard. Spotify also requires the app's owner to have Premium.",
          suggestConnect: true,
        }
      : {
          message:
            "This albumshelf only works for a few invited accounts, a limit Spotify sets. To use it with your own library, connect your own Spotify app: it's free, takes two minutes and needs Spotify Premium.",
          suggestConnect: true,
        }
  }
  const detail = error instanceof Error ? error.message : String(error)
  return { message: `Could not complete Spotify login: ${detail}`, suggestConnect: false }
}

export function CallbackPage() {
  const navigate = useNavigate()
  const { refreshUser } = useAuth()
  const queryClient = useQueryClient()
  const [failure, setFailure] = useState<Failure | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return

    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')
    const authError = params.get('error')

    if (authError) {
      setFailure({ message: 'Spotify login was cancelled or denied.', suggestConnect: false })
      return
    }

    if (!code) {
      setFailure({ message: 'Missing authorization code from Spotify.', suggestConnect: false })
      return
    }

    // A different app can mean a different account: drop the cached
    // library (and its IndexedDB copy) rather than show someone else's.
    const previousClientId = getClientId()
    exchangeCodeForTokens(code)
      .then(() => {
        if (getClientId() !== previousClientId) queryClient.clear()
        return refreshUser()
      })
      .then((error) => {
        if (error) throw error
        navigate('/albums', { replace: true })
      })
      .catch((error: unknown) => {
        console.error('Spotify login failed:', error)
        setFailure(describeFailure(error))
      })
  }, [navigate, refreshUser, queryClient])

  let actions: ReactNode = null
  if (failure) {
    actions = (
      <Actions>
        {failure.suggestConnect && <Link to="/connect">Use your own Spotify app</Link>}
        <Link to="/">Back to start</Link>
      </Actions>
    )
  }

  return (
    <Wrapper>
      <Message role={failure ? 'alert' : 'status'}>
        {failure?.message ?? 'Connecting to your Spotify account…'}
      </Message>
      {actions}
    </Wrapper>
  )
}
