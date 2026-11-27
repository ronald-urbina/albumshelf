import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import styled, { keyframes } from 'styled-components'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useHeaderBack } from '../../context/HeaderBackContext'
import { AlbumTypeFilter } from '../AlbumTypeFilter'
import { BackButton } from '../BackButton'
import { Logo } from '../Logo'
import { LoginCta } from '../LoginCta'
import { CloseIcon, DiceIcon, InfoIcon, LogoutIcon } from '../Player/icons'
import { SiteCredits } from '../SiteCredits'
import { SquircleButton } from '../SquircleButton'
import { useRandomAlbum } from '../../hooks/useRandomAlbum'
import {
  abbreviateClientId,
  getCustomClientId,
  setCustomClientId,
} from '../../lib/spotify/clientId'

// Three columns so the filter tabs stay centered regardless of how wide
// the logo or the user area is. On mobile the tabs drop to a second row
// of their own so they never collide with the logo or the avatar.
const StyledHeader = styled.header`
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  grid-template-areas: 'logo filter user';
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => `${theme.space.md} ${theme.space.xl}`};
  // Translucent black, like the player, so the cover glow shows through
  // on the album pages (which run under it, see App's AppShell).
  background: #000000b3;

  // Sideways phones: every pixel of height goes to the coverflow, and the
  // sides only need a phone's margin, not a desktop gutter.
  @media ${({ theme }) => theme.query.shortLandscape} {
    padding: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
  }

  // Mobile: a floating glass bubble, like the player bar (see Player's
  // Bar), instead of a flat strip — the page scrolling under it is blurred
  // rather than read through it. The 8px inset matches the round buttons'
  // gap to the edge on every side; 1.75rem is half a one-row bubble's
  // height (40px buttons + 2 × 8px), so one row is a pill and two rows
  // (with the filter tabs) a rounded card. Its margin counts toward
  // --header-height (see App's useChromeInsets).
  @media ${({ theme }) => theme.query.mobile} {
    grid-template-columns: 1fr auto;
    grid-template-areas: 'logo user';
    row-gap: ${({ theme }) => theme.space.sm};

    // The tabs' row only exists where the tabs do (/albums): an empty
    // second row would still add the row-gap under the first.
    &[data-filter='true'] {
      grid-template-areas:
        'logo user'
        'filter filter';
    }

    margin: ${({ theme }) => `${theme.space.sm} ${theme.space.sm} 0`};
    padding: ${({ theme }) => `${theme.space.sm} ${theme.space.sm} ${theme.space.sm} ${theme.space.md}`};
    border: 1px solid ${({ theme }) => theme.color.glassBorder};
    border-radius: 1.75rem;
    backdrop-filter: blur(24px);
    -webkit-backdrop-filter: blur(24px);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);

    // Led by the round back button, not the logo: same 8px inset as the
    // other sides, so the button sits evenly in the bubble's curve.
    &[data-back='true'] {
      padding-left: ${({ theme }) => theme.space.sm};
    }
  }
`

// The page's back button (see useRegisterHeaderBack) sits before the logo.
const Brand = styled.div`
  grid-area: logo;
  justify-self: start;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
`

const LogoLink = styled(Link)`
  display: flex;
`

const FilterArea = styled.div`
  grid-area: filter;
  justify-self: center;
`

const UserArea = styled.div`
  grid-area: user;
  justify-self: end;
  position: relative;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
`

const roll = keyframes`
  to {
    transform: rotate(360deg);
  }
`

// Opens a random saved album (useRandomAlbum). The die spins while a pick
// past the loaded pages is being fetched. Labeled, because the die alone
// didn't say what it does; stretched to fit the text.
const RandomAlbumButton = styled(SquircleButton)`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  width: auto;
  padding: 0 ${({ theme }) => theme.space.md};
  font-family: inherit;
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: 700;
  white-space: nowrap;

  &[aria-busy='true'] svg {
    animation: ${roll} 0.6s linear infinite;
  }

  // Narrow phones: just the die, or it doesn't fit next to the logo and
  // the page's back button.
  @media (max-width: ${({ theme }) => theme.breakpoint.sm}) {
    width: 40px;
    padding: 0;
    justify-content: center;

    span {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    &[aria-busy='true'] svg {
      animation: none;
    }
  }
`

// Without a session, in place of the avatar: the login button (see
// LoginCta). On the home it's in the intro instead, and only shows up
// here once the intro has collapsed (mobile; HomePage marks the shell
// with data-intro-collapsed). Mobile: just "Log in" (the rest is in a
// span that drops out). Narrow phones with a back button (album pages)
// have no room for it at all; those pages link to /connect in their hints.
const LoginArea = styled.div`
  display: flex;

  &[data-home='true'] {
    display: none;
  }

  [data-intro-collapsed='true'] &[data-home='true'] {
    display: flex;
  }

  @media ${({ theme }) => theme.query.mobile} {
    span {
      display: none;
    }
  }

  @media (max-width: ${({ theme }) => theme.breakpoint.sm}) {
    &[data-compact='true'] {
      display: none;
    }
  }
`

// Desktop only: on mobile "About" moves into the avatar menu.
const AboutButton = styled(SquircleButton)`
  @media ${({ theme }) => theme.query.mobile} {
    display: none;
  }
`

// Without a session there's no avatar menu to hold "About", so the info
// button shows on mobile too: it's where the intro's text lives once it
// collapses.
const DemoAboutButton = styled(SquircleButton)``

const Avatar = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
`

const AvatarInitial = styled.span`
  font-size: ${({ theme }) => theme.font.size.md};
  font-weight: 700;
`

const Menu = styled.div`
  position: absolute;
  top: calc(100% + ${({ theme }) => theme.space.sm});
  right: 0;
  z-index: 10;
  min-width: 180px;
  padding: ${({ theme }) => theme.space.xs};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.surfaceRaised};
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
`

const MenuUserName = styled.p`
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  font-size: ${({ theme }) => theme.font.size.xs};
  color: ${({ theme }) => theme.color.textMuted};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const MenuItem = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  width: 100%;
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  border: none;
  border-radius: ${({ theme }) => theme.radius.md};
  background: transparent;
  color: ${({ theme }) => theme.color.text};
  font-size: ${({ theme }) => theme.font.size.sm};
  text-align: left;

  &:hover,
  &:focus-visible {
    background: ${({ theme }) => theme.color.surfaceHover};
    outline: none;
  }
`

// Same reason as AboutButton, inverted: the menu's About is mobile only.
const MobileMenuItem = styled(MenuItem)`
  @media ${({ theme }) => theme.query.notMobile} {
    display: none;
  }
`

// margin: auto puts it back in the middle of the screen: the global reset
// zeroes the browser's own centering margin for modal dialogs.
const AboutDialog = styled.dialog`
  margin: auto;
  width: min(420px, calc(100vw - 32px));
  padding: ${({ theme }) => theme.space.lg};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.surfaceRaised};
  color: ${({ theme }) => theme.color.text};

  &::backdrop {
    background: rgba(0, 0, 0, 0.6);
  }

  h2 {
    // Clear of the close button in the corner.
    margin-bottom: ${({ theme }) => theme.space.sm};
    padding-right: ${({ theme }) => theme.space.xxl};
    font-size: ${({ theme }) => theme.font.size.lg};

    span {
      color: ${({ theme }) => theme.color.accent};
    }
  }

  p {
    margin-bottom: ${({ theme }) => theme.space.md};
    color: ${({ theme }) => theme.color.textMuted};
    font-size: ${({ theme }) => theme.font.size.sm};
  }
`

// "See your own library" block, for visitors without a session: what the
// home's intro says, kept here once it has collapsed on mobile.
const DialogConnect = styled.section`
  margin-bottom: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => theme.space.md};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.glass};

  h3 {
    margin-bottom: ${({ theme }) => theme.space.xs};
    font-size: ${({ theme }) => theme.font.size.md};
  }

  p {
    margin-bottom: ${({ theme }) => theme.space.md};
  }
`

const DialogConnectActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.xs};
`

// Credits and Spotify notices, set off from the description above.
const DialogCredits = styled(SiteCredits)`
  padding-top: ${({ theme }) => theme.space.md};
  border-top: 1px solid ${({ theme }) => theme.color.border};

  // Its own small type and spacing, not the dialog's paragraphs.
  p {
    margin-bottom: 0;
    font-size: ${({ theme }) => theme.font.size.xs};
  }
`

// The header's own icon tile, in the dialog's top-right corner (a modal
// dialog is positioned, so absolute is relative to it).
const DialogCloseButton = styled(SquircleButton)`
  position: absolute;
  top: ${({ theme }) => theme.space.md};
  right: ${({ theme }) => theme.space.md};
`

export function Header() {
  const { user, isAuthenticated, isLoading, logout } = useAuth()
  const { pathname } = useLocation()
  const onBack = useHeaderBack()
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const userAreaRef = useRef<HTMLDivElement>(null)
  const aboutRef = useRef<HTMLDialogElement>(null)
  const { pickRandomAlbum, isPicking } = useRandomAlbum()
  const navigate = useNavigate()
  // Only rendered inside the menu, which never opens during the prerender,
  // so reading localStorage here is safe.
  const customClientId = isMenuOpen ? getCustomClientId() : null

  // The header stays mounted across routes, and so does its modal dialog:
  // a link inside it (Log in → /connect, Privacy in the credits) would
  // navigate underneath and leave it open over the new page.
  useEffect(() => {
    aboutRef.current?.close()
  }, [pathname])

  // Publishes this header's height (margins included) on the shell as
  // --header-height right after every render, ahead of App's
  // ResizeObserver: layout effects run in tree order and the header comes
  // before the route, so a page's own layout effects (the coverflow's
  // reverse Flip back from an album page) already see the new height.
  // Otherwise a height change between routes (the /albums filter row)
  // landed a frame late and shifted the row under the Flip.
  const headerRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const header = headerRef.current
    const shell = header?.parentElement
    if (!header || !shell) return
    const style = getComputedStyle(header)
    const height =
      header.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom)
    shell.style.setProperty('--header-height', `${height}px`)
  })

  // Closes the menu on a click outside it or on Escape.
  useEffect(() => {
    if (!isMenuOpen) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!userAreaRef.current?.contains(event.target as Node)) {
        setIsMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMenuOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isMenuOpen])

  function openAbout() {
    setIsMenuOpen(false)
    aboutRef.current?.showModal()
  }

  // Back to the home afterwards: without a session every page still works
  // (on the demo library), so nothing would redirect on its own and the
  // user would stay put, looking at the demo where their library was.
  function handleLogout() {
    setIsMenuOpen(false)
    logout()
    navigate('/', { replace: true })
  }

  // Logging out also clears the cached library: another account may use
  // the next app.
  function forgetClientId() {
    setIsMenuOpen(false)
    setCustomClientId(null)
    logout()
    navigate('/', { replace: true })
  }

  const userName = user?.display_name ?? 'Spotify user'
  // /connect is a setup page: no random album, no link to itself.
  const isConnectPage = pathname === '/connect'

  return (
    <StyledHeader
      ref={headerRef}
      data-back={onBack ? 'true' : undefined}
      data-filter={pathname === '/albums' ? 'true' : undefined}
    >
      <Brand>
        {onBack && <BackButton onClick={onBack} />}
        <LogoLink to="/">
          <Logo />
        </LogoLink>
      </Brand>

      {pathname === '/albums' && (
        <FilterArea>
          <AlbumTypeFilter />
        </FilterArea>
      )}

      {/* No session: the demo library. The die works on it too. */}
      {!isAuthenticated && !isLoading && (
        <UserArea>
          {!isConnectPage && (
            <RandomAlbumButton
              type="button"
              aria-label="Surprise me"
              title="Open a random album from the demo library"
              aria-busy={isPicking}
              onClick={() => void pickRandomAlbum()}
            >
              <DiceIcon />
              <span>Surprise me</span>
            </RandomAlbumButton>
          )}
          <DemoAboutButton type="button" aria-label="About albumshelf" onClick={openAbout}>
            <InfoIcon />
          </DemoAboutButton>
          {!isConnectPage && (
            <LoginArea
              data-compact={onBack ? 'true' : undefined}
              data-home={pathname === '/' ? 'true' : undefined}
            >
              <LoginCta />
            </LoginArea>
          )}
        </UserArea>
      )}

      {isAuthenticated && user && (
        <UserArea ref={userAreaRef}>
          {!isConnectPage && (
            <RandomAlbumButton
              type="button"
              aria-label="Surprise me"
              title="Open a random album from your library"
              aria-busy={isPicking}
              onClick={() => void pickRandomAlbum()}
            >
              <DiceIcon />
              <span>Surprise me</span>
            </RandomAlbumButton>
          )}
          <AboutButton type="button" aria-label="About albumshelf" onClick={openAbout}>
            <InfoIcon />
          </AboutButton>
          <SquircleButton
            type="button"
            aria-label={`Account menu for ${userName}`}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            onClick={() => setIsMenuOpen((open) => !open)}
          >
            {user.images[0] ? (
              <Avatar src={user.images[0].url} alt="" />
            ) : (
              <AvatarInitial aria-hidden="true">
                {userName.charAt(0).toUpperCase()}
              </AvatarInitial>
            )}
          </SquircleButton>

          {isMenuOpen && (
            <Menu role="menu">
              <MenuUserName>{userName}</MenuUserName>
              {customClientId && (
                <MenuUserName>Your app · {abbreviateClientId(customClientId)}</MenuUserName>
              )}
              <MobileMenuItem type="button" role="menuitem" onClick={openAbout}>
                About
              </MobileMenuItem>
              <MenuItem type="button" role="menuitem" onClick={handleLogout}>
                <LogoutIcon />
                Log out
              </MenuItem>
              {customClientId && (
                <MenuItem type="button" role="menuitem" onClick={forgetClientId}>
                  Forget my Client ID
                </MenuItem>
              )}
            </Menu>
          )}
        </UserArea>
      )}

      <AboutDialog ref={aboutRef} aria-labelledby="about-title">
        <h2 id="about-title">
          album<span>shelf</span>
        </h2>
        <p>
          Your saved Spotify albums on a shelf you can flip through, cover by
          cover. Open one and play it start to finish, or roll the die.
        </p>
        {!isAuthenticated && (
          <DialogConnect>
            <h3>See your own library</h3>
            <p>This is a demo. Connect your Spotify app to see yours: free, two minutes, needs Premium.</p>
            <DialogConnectActions>
              <LoginCta />
            </DialogConnectActions>
          </DialogConnect>
        )}
        <p>No server: everything stays between your browser and Spotify.</p>
        <DialogCredits />
        <form method="dialog">
          <DialogCloseButton type="submit" aria-label="Close" title="Close">
            <CloseIcon />
          </DialogCloseButton>
        </form>
      </AboutDialog>
    </StyledHeader>
  )
}
