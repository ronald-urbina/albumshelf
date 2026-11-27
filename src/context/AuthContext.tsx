import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { fetchCurrentUser } from '../lib/spotify/client'
import { clearTokens, loadTokens } from '../lib/spotify/tokenStorage'
import type { SpotifyUserProfile } from '../lib/spotify/types'

interface AuthContextValue {
  isAuthenticated: boolean
  isLoading: boolean
  /**
   * Tokens were found in storage on load. Lets pages treat a reload with a
   * session as logged in while /me is still being checked (see useLibrary).
   */
  hasStoredSession: boolean
  user: SpotifyUserProfile | null
  logout: () => void
  /**
   * Reloads the profile. Resolves with what went wrong (for the callback
   * page to explain, e.g. a 403 from an app's allowlist), or null.
   */
  refreshUser: () => Promise<unknown>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SpotifyUserProfile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [hasStoredSession, setHasStoredSession] = useState(false)
  // Also wipes what's persisted to IndexedDB (the persister re-saves the
  // now-empty cache), so a different account never sees this one's albums.
  const queryClient = useQueryClient()

  async function refreshUser(): Promise<unknown> {
    if (typeof window === 'undefined' || !loadTokens()) {
      setUser(null)
      setIsLoading(false)
      return null
    }

    try {
      const profile = await fetchCurrentUser()
      setUser(profile)
      return null
    } catch (error: unknown) {
      clearTokens()
      queryClient.clear()
      setUser(null)
      setHasStoredSession(false)
      return error
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    // In the effect, not the initial state: storage doesn't exist in the
    // prerender, and the first render must match it.
    setHasStoredSession(loadTokens() !== null)
    void refreshUser()
    // Mount-only; refreshUser only closes over stable setters/queryClient.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function logout(): void {
    clearTokens()
    queryClient.clear()
    setUser(null)
    setHasStoredSession(false)
  }

  const value = useMemo(
    () => ({
      isAuthenticated: user !== null,
      isLoading,
      hasStoredSession,
      user,
      logout,
      refreshUser,
    }),
    // logout/refreshUser only close over stable setters/queryClient.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, isLoading, hasStoredSession],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
