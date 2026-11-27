import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import styled, { useTheme } from 'styled-components'
import { Navigate } from 'react-router-dom'
import { LibraryCoverflow } from '../components/LibraryCoverflow'
import { LoginCta } from '../components/LoginCta'
import { SiteCredits } from '../components/SiteCredits'
import { useLibrary } from '../hooks/useLibrary'

// One screen, no page scroll: a scrolling page would fight the coverflow,
// which scrolls vertically on mobile. The coverflow fills it all and the
// intro sits over its top, so the covers' glow runs up under the intro
// like it does under the header on /albums, instead of being cut at a hard
// edge where a row below the intro would start.
// Isolated so the intro's z-index stacks only against the coverflow, not
// the header it would otherwise paint over (both live in App's shell).
const Page = styled.div`
  position: relative;
  isolation: isolate;
  height: 100%;
`

// Translucent like the header it continues (see Header), over the
// coverflow's top padding. Clicks only land on its links and buttons, so
// drags that start over it still reach the row.
const Intro = styled.section`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 1;
  pointer-events: none;
  // Fades out at the bottom instead of ending in a hard line over the glow.
  background: linear-gradient(
    to bottom,
    #000000b3 calc(100% - ${({ theme }) => theme.space.lg}),
    transparent
  );
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  padding: calc(var(--header-height, 0px) + ${({ theme }) => theme.space.lg})
    ${({ theme }) => theme.space.lg} ${({ theme }) => theme.space.lg};
  text-align: center;

  a,
  button {
    pointer-events: auto;
  }

  // Phones (portrait or sideways), once the coverflow has been scrolled:
  // the header is enough (the login button moves there) and the covers
  // get the screen. Its text lives in the header's info dialog too.
  @media ${({ theme }) => theme.query.mobile},
    ${({ theme }) => theme.query.shortLandscape} {
    &[data-collapsed='true'] {
      display: none;
    }
  }

  // Sideways phones: in the empty space left of the first album (half the
  // screen minus half a cover, see AlbumGrid's EdgeSpacer), vertically
  // centered, rather than a band on top. The coverflow then has its final
  // height from the start; scrolling collapses the intro anyway, before
  // covers slide in under it.
  @media ${({ theme }) => theme.query.shortLandscape} {
    top: var(--header-height, 0px);
    bottom: 0;
    right: auto;
    width: calc(50vw - 9rem);
    justify-content: center;
    align-items: flex-start;
    gap: ${({ theme }) => theme.space.sm};
    padding: ${({ theme }) => theme.space.md};
    text-align: left;
    background: linear-gradient(
      to right,
      #000000b3 calc(100% - ${({ theme }) => theme.space.lg}),
      transparent
    );
  }

  @media ${({ theme }) => theme.query.mobile} {
    gap: ${({ theme }) => theme.space.sm};
    padding-top: calc(var(--header-height, 0px) + ${({ theme }) => theme.space.md});
  }
`

const Headline = styled.h1`
  font-size: clamp(1.75rem, 4vw, ${({ theme }) => theme.font.size.xxl});
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.05;

  span {
    color: ${({ theme }) => theme.color.accent};
  }

  @media ${({ theme }) => theme.query.shortLandscape} {
    font-size: ${({ theme }) => theme.font.size.xl};
  }
`

// Before anyone sets up an app: full playback (and Spotify's rules for
// developer apps) need Premium.
const PremiumNote = styled.p`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.xs};

  @media ${({ theme }) => theme.query.shortLandscape} {
    display: none;
  }
`

const Pitch = styled.p`
  max-width: 520px;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.md};

  @media ${({ theme }) => theme.query.mobile} {
    font-size: ${({ theme }) => theme.font.size.sm};
  }

  // Too little height to spare: the headline says enough.
  @media ${({ theme }) => theme.query.shortLandscape} {
    display: none;
  }
`

// Credits and Spotify notices along the bottom, over the coverflow like
// the intro at the top; only its links take clicks.
const Credits = styled.footer`
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1;
  padding: ${({ theme }) => `${theme.space.lg} ${theme.space.lg} ${theme.space.md}`};
  background: linear-gradient(to top, #000000b3, transparent);
  pointer-events: none;

  a {
    pointer-events: auto;
  }

  // Mobile: the credits move to the end of the coverflow (see
  // LibraryCoverflow's end card) and the info dialog.
  @media ${({ theme }) => theme.query.mobile} {
    display: none;
  }

  // Sideways phones: slides away while the coverflow scrolls, like the
  // header and player (see App's AppShell, data-chrome-scrolling).
  transition: transform 0.25s ease, opacity 0.25s ease;

  [data-chrome-scrolling='true'] & {
    @media ${({ theme }) => theme.query.shortLandscape} {
      transform: translateY(100%);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

// The demo coverflow, over the whole page like on /albums. The coverflow
// pads itself by --header-height / --footer-height to keep covers clear
// of the chrome; here those are the intro's full height (header included,
// see its padding) and the credits', measured into --intro-height and
// --credits-height — or just the header's, once the intro has collapsed.
// (No player bar here: nothing plays in the demo.)
const DemoArea = styled.div`
  --header-height: var(--intro-height, 0px);
  --footer-height: var(--credits-height, 0px);
  height: 100%;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  container-type: size;
`

// Scroll the row this far before the intro collapses. Ignores the small
// nudge scroll-snap gives the row as it loads.
const COLLAPSE_SCROLL_PX = 40
// In memory only (no storage): survives going to an album page and back,
// so the layout the reverse Flip lands in is the one the user left, but a
// reload brings the intro back.
let introCollapsedThisVisit = false


/**
 * Publishes the intro's and credits' heights for DemoArea (--intro-height,
 * --credits-height), and follows them as they change. A component of its
 * own, rendered before the coverflow, because layout effects run in tree
 * order: this way the insets are right before AlbumGrid's own layout
 * effect runs the reverse Flip back from an album page. Measured in the
 * page's effect instead, they landed mid-Flip, the row shifted under it
 * and the cover flew to the wrong place. The elements are looked up in
 * the DOM rather than through refs: React attaches refs in that same tree
 * order, so the intro's and the page's aren't set yet when this runs.
 */
function ChromeInsets() {
  const theme = useTheme()
  useLayoutEffect(() => {
    const page = document.querySelector<HTMLElement>('[data-home-page]')
    const intro = page?.querySelector<HTMLElement>('[data-home-intro]')
    const credits = page?.querySelector<HTMLElement>('[data-home-credits]')
    if (!page || !intro || !credits) return
    const sideways = window.matchMedia(theme.query.shortLandscape)
    const update = () => {
      // The covers always clear the header, whose height the page
      // inherits. The intro adds to it only as a band on top: collapsed
      // (display: none) it measures 0, and sideways it's a column beside
      // the covers, not above them.
      const headerHeight =
        parseFloat(getComputedStyle(page).getPropertyValue('--header-height')) || 0
      const introHeight = sideways.matches ? 0 : intro.offsetHeight
      page.style.setProperty('--intro-height', `${introHeight || headerHeight}px`)
      page.style.setProperty('--credits-height', `${credits.offsetHeight}px`)
    }
    const observer = new ResizeObserver(update)
    observer.observe(intro)
    observer.observe(credits)
    sideways.addEventListener('change', update)
    update()
    return () => {
      observer.disconnect()
      sideways.removeEventListener('change', update)
    }
  })
  return null
}

export function HomePage() {
  const library = useLibrary()
  const theme = useTheme()

  // Publishes the intro's height for DemoArea. Follows it as it changes
  // (wrapping, breakpoints, the header's own height).
  const pageRef = useRef<HTMLDivElement>(null)
  const demoAreaRef = useRef<HTMLDivElement>(null)

  // Phones (portrait or sideways): the intro collapses on the first real
  // scroll of the coverflow. Not remembered: a reload brings it back.
  // Desktop has room and keeps it.
  const [isIntroCollapsed, setIsIntroCollapsed] = useState(() => introCollapsedThisVisit)
  useEffect(() => {
    const area = demoAreaRef.current
    if (!area || isIntroCollapsed) return
    const phone = window.matchMedia(
      `${theme.query.mobile}, ${theme.query.shortLandscape}`,
    )
    // The row's position when the user starts interacting (wheel, touch,
    // pointer), taken before it moves. Scrolls with no interaction before
    // them (the load-time snap, the return from an album page) never
    // collapse it, and one big wheel jump still counts in full. Either
    // axis: the row scrolls vertically in portrait, sideways in landscape.
    const row = () => area.querySelector<HTMLElement>('section[aria-label="Saved albums"]')
    let start: { top: number; left: number } | null = null
    const handleInteractionStart = () => {
      const el = row()
      if (el && !start) start = { top: el.scrollTop, left: el.scrollLeft }
    }
    // scroll doesn't bubble; a capturing listener on the area sees the
    // row's (AlbumGrid's scroller) without reaching into it.
    const handleScroll = (event: Event) => {
      const el = event.target
      if (!phone.matches || !start || !(el instanceof HTMLElement)) return
      const moved = Math.max(
        Math.abs(el.scrollTop - start.top),
        Math.abs(el.scrollLeft - start.left),
      )
      if (moved < COLLAPSE_SCROLL_PX) return
      introCollapsedThisVisit = true
      setIsIntroCollapsed(true)
    }
    const starts = ['wheel', 'touchstart', 'pointerdown'] as const
    for (const type of starts) {
      area.addEventListener(type, handleInteractionStart, { capture: true, passive: true })
    }
    area.addEventListener('scroll', handleScroll, { capture: true, passive: true })
    return () => {
      for (const type of starts) {
        area.removeEventListener(type, handleInteractionStart, { capture: true })
      }
      area.removeEventListener('scroll', handleScroll, { capture: true })
    }
  }, [isIntroCollapsed, theme.query.mobile, theme.query.shortLandscape, library.mode])

  // Tells the header (outside this tree) that the intro, and its login
  // button, are gone: the header shows its own login then (see Header's
  // LoginArea).
  useEffect(() => {
    const shell = pageRef.current?.closest<HTMLElement>('[data-chrome-overlay]')
    if (!shell || !isIntroCollapsed) return
    shell.dataset.introCollapsed = 'true'
    return () => {
      delete shell.dataset.introCollapsed
    }
  }, [isIntroCollapsed, library.mode])


  // With a session (or one stored, still being checked), go straight to
  // the user's own library.
  if (library.mode === 'spotify') {
    return <Navigate to="/albums" replace />
  }

  return (
    <Page ref={pageRef} data-home-page>
      <ChromeInsets />
      <Intro data-home-intro data-collapsed={isIntroCollapsed ? 'true' : undefined}>
        <Headline>
          Meet your collection <span>again</span>
        </Headline>
        <Pitch>
          Your saved Spotify albums on a shelf you can flip through, cover by
          cover. This is a demo: log in with Spotify to see yours.
        </Pitch>
        <LoginCta />
        <PremiumNote>Needs Spotify Premium</PremiumNote>
      </Intro>
      <DemoArea ref={demoAreaRef}>
        <LibraryCoverflow />
      </DemoArea>
      <Credits data-home-credits>
        <SiteCredits compact />
      </Credits>
    </Page>
  )
}
