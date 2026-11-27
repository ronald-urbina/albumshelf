import {
  CODE_VERIFIER_STORAGE_KEY,
  PENDING_CLIENT_ID_STORAGE_KEY,
  SPOTIFY_AUTHORIZE_URL,
  SPOTIFY_REDIRECT_URI,
  SPOTIFY_SCOPES,
  SPOTIFY_TOKEN_URL,
} from './config'
import { getClientId, setCustomClientId } from './clientId'
import { createCodeChallenge, createCodeVerifier } from './pkce'
import { saveTokens } from './tokenStorage'
import type { SpotifyTokens } from './types'

/**
 * Thrown when Spotify's token endpoint refuses a request. `code` is its
 * OAuth error (e.g. "invalid_client" for a Client ID it doesn't know).
 */
export class SpotifyAuthError extends Error {
  readonly status: number
  readonly code: string | null

  constructor(status: number, code: string | null, detail: string) {
    super(`Spotify token request failed (${status}): ${detail}`)
    this.name = 'SpotifyAuthError'
    this.status = status
    this.code = code
  }
}

/**
 * Starts the PKCE login. `clientId` defaults to the one in use (the
 * user's own, or the deploy's); the connect page passes a newly pasted
 * one, which is only saved once the login has worked (see
 * exchangeCodeForTokens), so a typo never sticks.
 */
export async function redirectToSpotifyLogin(clientId = getClientId()): Promise<void> {
  const codeVerifier = createCodeVerifier()
  const codeChallenge = await createCodeChallenge(codeVerifier)
  sessionStorage.setItem(CODE_VERIFIER_STORAGE_KEY, codeVerifier)
  sessionStorage.setItem(PENDING_CLIENT_ID_STORAGE_KEY, clientId)
  console.log('[albumshelf] stored code verifier before redirect:', {
    written: codeVerifier,
    readBack: sessionStorage.getItem(CODE_VERIFIER_STORAGE_KEY),
  })

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: SPOTIFY_REDIRECT_URI,
    scope: SPOTIFY_SCOPES,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
  })

  window.location.assign(`${SPOTIFY_AUTHORIZE_URL}?${params.toString()}`)
}

async function requestTokens(body: URLSearchParams): Promise<SpotifyTokens> {
  const response = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })

  if (!response.ok) {
    const errorBody = await response.text()
    let code: string | null = null
    try {
      code = (JSON.parse(errorBody) as { error?: string }).error ?? null
    } catch {
      // Not JSON; the raw body still goes into the message.
    }
    throw new SpotifyAuthError(response.status, code, errorBody)
  }

  const data = (await response.json()) as {
    access_token: string
    refresh_token?: string
    expires_in: number
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? '',
    expiresAt: Date.now() + data.expires_in * 1000,
  }
}

export async function exchangeCodeForTokens(code: string): Promise<SpotifyTokens> {
  const codeVerifier = sessionStorage.getItem(CODE_VERIFIER_STORAGE_KEY)
  console.log('[albumshelf] reading code verifier on callback:', {
    codeVerifier,
    allSessionKeys: Object.keys(sessionStorage),
  })
  if (!codeVerifier) {
    throw new Error('Missing PKCE code verifier — restart the login flow')
  }

  // The exchange must repeat the Client ID the login was started with.
  const clientId = sessionStorage.getItem(PENDING_CLIENT_ID_STORAGE_KEY) ?? getClientId()
  const tokens = await requestTokens(
    new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: SPOTIFY_REDIRECT_URI,
      code_verifier: codeVerifier,
    }),
  )

  sessionStorage.removeItem(CODE_VERIFIER_STORAGE_KEY)
  sessionStorage.removeItem(PENDING_CLIENT_ID_STORAGE_KEY)
  // Saved with the tokens, so refreshes use the ID they were issued to.
  setCustomClientId(clientId)
  saveTokens(tokens)
  return tokens
}

export async function refreshTokens(refreshToken: string): Promise<SpotifyTokens> {
  const tokens = await requestTokens(
    new URLSearchParams({
      // The ID these tokens were issued to: it only changes through a new
      // login, which replaces the tokens too.
      client_id: getClientId(),
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  )

  const merged: SpotifyTokens = {
    ...tokens,
    refreshToken: tokens.refreshToken || refreshToken,
  }
  saveTokens(merged)
  return merged
}
