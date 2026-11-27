import { TOKEN_STORAGE_KEY } from './config'
import type { SpotifyTokens } from './types'

export function saveTokens(tokens: SpotifyTokens): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens))
}

export function loadTokens(): SpotifyTokens | null {
  const raw = localStorage.getItem(TOKEN_STORAGE_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as SpotifyTokens
  } catch {
    return null
  }
}

export function clearTokens(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY)
}

export function isTokenExpired(tokens: SpotifyTokens): boolean {
  return Date.now() >= tokens.expiresAt
}
