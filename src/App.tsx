import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import styled, { ThemeProvider } from 'styled-components'
import { QueryClient } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { theme } from './styles/theme'
import {
  PERSISTED_QUERY_MAX_AGE,
  queryPersister,
  shouldPersistQuery,
} from './lib/queryPersistence'
import { GlobalStyle } from './styles/GlobalStyle'
import { AuthProvider } from './context/AuthContext'
import { PlayerProvider } from './context/PlayerContext'
import { AlbumTransitionProvider } from './context/AlbumTransitionContext'
import { HeaderBackProvider } from './context/HeaderBackContext'
import { CoverflowOpenerProvider } from './context/CoverflowOpenerContext'
import { Player } from './components/Player'
import { DevicePicker } from './components/DevicePicker'
import { Header } from './components/Header'

const RouteArea = styled.div`
  grid-area: main;
  min-height: 0;
  overflow-y: auto;
`

// One grid for every screen size: header and player take their natural
// height, the route gets everything in between and scrolls inside it — so
// the coverflow is always bounded by exactly the space between the two.
// The header/footer rows collapse to nothing when either isn't rendered
// (no header on the landing/callback pages, no player until something plays).
const AppShell = styled.div`
  height: 100dvh;
  display: grid;
  grid-template-areas:
    'header'
    'main'
    'footer';
  grid-template-rows: auto minmax(0, 1fr) auto;
  grid-template-columns: minmax(0, 1fr);

  > header {
    grid-area: header;
  }

  > footer {
    grid-area: footer;
  }

  // Coverflow: the route runs under the header and player so the focused
  // cover's glow isn't cut off at their edges. They stay in their rows on
  // top of it, translucent; the coverflow pads itself by their heights
  // (--header-height / --footer-height) to keep covers in the clear area.
  &[data-chrome-overlay='true'] {
    > header,
    > footer {
      position: relative;
      z-index: 1;
    }

    > ${RouteArea} {
      grid-area: 1 / 1 / -1 / -1;
    }
  }

  // Phones held sideways, while the coverflow scrolls (see
  // useHideChromeWhileScrolling): the header slides up and the player down,
  // out of the way, and come back once it stops. Moved, not removed, so
  // the insets (--header-height / --footer-height) don't change.
  @media ${({ theme }) => theme.query.shortLandscape} {
    > header,
    > footer {
      transition: transform 0.25s ease, opacity 0.25s ease;
    }

    // The player is a mini player in the bottom-right corner (see Player's
    // Bar), out of the grid: its row collapses and the route, the
    // coverflow included, gets the whole height (useChromeInsets reports
    // --footer-height as 0). Fixed rather than absolute: the shell is
    // exactly the viewport, so it's the same corner without depending on
    // a positioned ancestor. Listed with the overlay selector too, which
    // otherwise wins with its position: relative.
    > footer,
    &[data-chrome-overlay='true'] > footer {
      position: fixed;
      right: ${({ theme }) => theme.space.md};
      bottom: ${({ theme }) => theme.space.sm};
      z-index: 2;
      margin: 0;
    }

    &[data-chrome-scrolling='true'] {
      > header {
        transform: translateY(-100%);
        opacity: 0;
        pointer-events: none;
      }

      > footer {
        transform: translateY(calc(100% + ${({ theme }) => theme.space.md}));
        opacity: 0;
        pointer-events: none;
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    > header,
    > footer {
      transition: none;
    }
  }
`

// Routes whose content runs under the header and player (see AppShell):
// the coverflow (also on the home) and the album detail pages, so their
// cover glow isn't cut.
function hasChromeOverlay(pathname: string) {
  return pathname === '/' || pathname === '/albums' || pathname.startsWith('/albums/')
}

/**
 * Publishes the header's and player's current heights as --header-height
 * and --footer-height on the shell. Both come and go (per route, and the
 * player only once something plays), so the shell's children are
 * re-observed whenever they change.
 */
function useChromeInsets(shellRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const shell = shellRef.current
    if (!shell) return

    const update = () => {
      const header = shell.querySelector<HTMLElement>(':scope > header')
      const footer = shell.querySelector<HTMLElement>(':scope > footer')
      // The player bar (and, on mobile, the floating header) have margins;
      // include them so content clears them.
      const outerHeight = (el: HTMLElement | null) =>
        el
          ? el.offsetHeight +
            parseFloat(getComputedStyle(el).marginTop) +
            parseFloat(getComputedStyle(el).marginBottom)
          : 0
      shell.style.setProperty('--header-height', `${outerHeight(header)}px`)
      // Out of the flow (the sideways mini player, see AppShell), the player
      // takes no room, so the coverflow doesn't shrink for it. Its height
      // goes in --player-overlay-height instead, for pages that have to
      // keep their last lines clear of the corner it sits in.
      const isFloating =
        footer !== null && ['fixed', 'absolute'].includes(getComputedStyle(footer).position)
      shell.style.setProperty('--footer-height', `${isFloating ? 0 : outerHeight(footer)}px`)
      shell.style.setProperty(
        '--player-overlay-height',
        `${isFloating && footer ? footer.offsetHeight : 0}px`,
      )
    }

    const resizeObserver = new ResizeObserver(update)
    const observeChildren = () => {
      resizeObserver.disconnect()
      shell
        .querySelectorAll<HTMLElement>(':scope > header, :scope > footer')
        .forEach((el) => resizeObserver.observe(el))
      update()
    }
    const mutationObserver = new MutationObserver(observeChildren)
    mutationObserver.observe(shell, { childList: true })
    observeChildren()
    // Turning the phone flips the player in and out of the flow, which a
    // ResizeObserver alone might miss if its size happened to match.
    const sideways = window.matchMedia(theme.query.shortLandscape)
    sideways.addEventListener('change', update)

    return () => {
      resizeObserver.disconnect()
      mutationObserver.disconnect()
      sideways.removeEventListener('change', update)
    }
  }, [shellRef])
}

// Full-bleed pages with their own hero layout and no app chrome.
const ROUTES_WITHOUT_HEADER = ['/callback', '/privacy', '/now-playing']
// The full-screen player already shows everything the bar would.
const ROUTES_WITHOUT_PLAYER_BAR = ['/now-playing']

// Separate from App so it renders inside the router/auth providers.
function AppLayout() {
  const { pathname } = useLocation()
  const shellRef = useRef<HTMLDivElement>(null)
  useChromeInsets(shellRef)

  return (
    <AppShell
      ref={shellRef}
      data-chrome-overlay={hasChromeOverlay(pathname)}
    >
      {!ROUTES_WITHOUT_HEADER.includes(pathname) && <Header />}
      <RouteArea>
        <Outlet />
      </RouteArea>
      {!ROUTES_WITHOUT_PLAYER_BAR.includes(pathname) && <Player />}
      <DevicePicker />
    </AppShell>
  )
}

function App() {
  // Created per app instance (not a module-level singleton) so vite-react-ssg's
  // Node-side render pass never leaks cached data between pages/builds.
  const [queryClient] = useState(() => new QueryClient())

  return (
    <ThemeProvider theme={theme}>
      <GlobalStyle />
      {/* Restores the coverflow's album list from IndexedDB on reload, so
          it renders straight away instead of a blank page while the list
          is refetched in the background. */}
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
          persister: queryPersister,
          maxAge: PERSISTED_QUERY_MAX_AGE,
          dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
        }}
      >
        <AuthProvider>
          <PlayerProvider>
            <AlbumTransitionProvider>
              <HeaderBackProvider>
                <CoverflowOpenerProvider>
                  <AppLayout />
                </CoverflowOpenerProvider>
              </HeaderBackProvider>
            </AlbumTransitionProvider>
          </PlayerProvider>
        </AuthProvider>
      </PersistQueryClientProvider>
    </ThemeProvider>
  )
}

export default App
