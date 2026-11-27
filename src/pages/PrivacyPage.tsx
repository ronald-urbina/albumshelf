import styled from 'styled-components'
import { Link } from 'react-router-dom'
import { SiteCredits } from '../components/SiteCredits'
import { DEVELOPER } from '../config/site'
import { SPOTIFY_PERMISSIONS } from '../lib/spotify/permissions'

// Spotify's Developer Terms ask apps used by Spotify users for a privacy
// policy. albumshelf has no server, so this mostly says what stays in the
// browser and how to clear it. Keep it true to the code: update it when
// storage keys, scopes or third parties change.
const EFFECTIVE_DATE = 'November 23, 2026'

const Page = styled.main`
  min-height: 100%;
  display: flex;
  justify-content: center;
  padding: ${({ theme }) => theme.space.xl} ${({ theme }) => theme.space.lg};
  background: radial-gradient(
    circle at top,
    ${({ theme }) => theme.color.surface},
    ${({ theme }) => theme.color.background}
  );

  @media ${({ theme }) => theme.query.mobile} {
    padding: ${({ theme }) => theme.space.lg} ${({ theme }) => theme.space.md};
  }
`

// Long-form text: a readable measure, plain lists with their markers back
// (GlobalStyle resets them) and links that look like links.
const Column = styled.article`
  width: 100%;
  max-width: 640px;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.md};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.md};
  line-height: 1.6;

  h2 {
    margin-top: ${({ theme }) => theme.space.lg};
    color: ${({ theme }) => theme.color.text};
    font-size: ${({ theme }) => theme.font.size.lg};
    line-height: 1.3;
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: ${({ theme }) => theme.space.xs};
    padding-left: ${({ theme }) => theme.space.lg};
    list-style: disc;
  }

  strong,
  code {
    color: ${({ theme }) => theme.color.text};
  }

  code {
    font-size: ${({ theme }) => theme.font.size.sm};
  }

  a {
    color: ${({ theme }) => theme.color.text};
    font-weight: 700;
  }
`

const HomeLink = styled(Link)`
  align-self: flex-start;
  font-size: ${({ theme }) => theme.font.size.sm};
  text-decoration: none;

  && {
    color: ${({ theme }) => theme.color.textMuted};
  }

  &:hover {
    text-decoration: underline;
  }

  span {
    color: ${({ theme }) => theme.color.accent};
  }
`

const Title = styled.h1`
  color: ${({ theme }) => theme.color.text};
  font-size: ${({ theme }) => theme.font.size.xl};
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.1;
`

const Effective = styled.p`
  font-size: ${({ theme }) => theme.font.size.sm};
`

const PageCredits = styled(SiteCredits)`
  margin-top: ${({ theme }) => theme.space.lg};
  padding-top: ${({ theme }) => theme.space.lg};
  border-top: 1px solid ${({ theme }) => theme.color.border};
`

const external = { target: '_blank', rel: 'noopener noreferrer' } as const

export function PrivacyPage() {
  return (
    <Page>
      <Column>
        <HomeLink to="/">
          ← album<span>shelf</span>
        </HomeLink>

        <Title>Privacy</Title>
        <Effective>Effective {EFFECTIVE_DATE}</Effective>

        <p>
          albumshelf has <strong>no server</strong>. It runs entirely in your
          browser and talks directly to Spotify. Nothing about you is sent to
          albumshelf&apos;s developer, and there are no analytics, ads or
          tracking cookies.
        </p>

        <h2>What albumshelf can access</h2>
        <p>
          When you log in, Spotify asks you to allow albumshelf to:
        </p>
        <ul>
          {SPOTIFY_PERMISSIONS.map((permission) => (
            <li key={permission}>{permission}</li>
          ))}
        </ul>
        <p>
          This is used only to show your library and to do what you ask, such
          as playing an album or liking a track. It changes nothing on your
          account unless you press a button for it, and it&apos;s never sold
          or shared.
        </p>

        <h2>What&apos;s stored, and where</h2>
        <p>Only in your browser, on your device:</p>
        <ul>
          <li>
            <strong>Your Spotify login</strong> (access and refresh tokens), in
            local storage (<code>albumwall:spotify_tokens</code>), so you stay
            logged in.
          </li>
          <li>
            <strong>Your own Client ID</strong>, if you connected your own
            Spotify app, in local storage (
            <code>albumwall:spotify_client_id</code>).
          </li>
          <li>
            <strong>Your saved albums list</strong>, cached in IndexedDB (
            <code>albumwall:query-cache</code>) for up to 7 days, so the wall
            appears instantly when you come back.
          </li>
          <li>
            <strong>Login codes</strong>, in session storage only while a
            login is in progress, then removed.
          </li>
          <li>
            <strong>Where you left the wall</strong>: the id of the album last
            centered, in session storage (
            <code>albumwall:coverflow_position</code>), so Back returns you to
            it. Cleared when you close the tab.
          </li>
        </ul>

        <h2>Third parties</h2>
        <ul>
          <li>
            <strong>Spotify</strong>: login (accounts.spotify.com), your
            library and playback (api.spotify.com), the Web Playback SDK
            (sdk.scdn.co) and album and artist images (i.scdn.co). Spotify
            handles that data under its own{' '}
            <a href="https://www.spotify.com/legal/privacy-policy/" {...external}>
              privacy policy
            </a>
            .
          </li>
          <li>
            <strong>Firebase Hosting</strong> (Google) serves this site and
            may keep standard technical logs, such as IP addresses, as any
            website host does, under{' '}
            <a href="https://firebase.google.com/support/privacy" {...external}>
              Firebase&apos;s privacy terms
            </a>
            .
          </li>
        </ul>

        <h2>Deleting your data</h2>
        <ul>
          <li>
            <strong>Log out</strong> (account menu) removes your login and the
            cached library from this browser.
          </li>
          <li>
            <strong>Forget my Client ID</strong> (account menu, or the connect
            page) also removes your own Client ID.
          </li>
          <li>
            To revoke albumshelf&apos;s access on Spotify&apos;s side, remove
            it from{' '}
            <a href="https://www.spotify.com/account/apps/" {...external}>
              your Spotify account&apos;s apps
            </a>
            .
          </li>
          <li>
            Clearing this site&apos;s data in your browser settings removes
            everything above at once.
          </li>
        </ul>

        <h2>Changes and contact</h2>
        <p>
          If this policy changes, the effective date above changes with it.
          For questions, contact {DEVELOPER.name} at{' '}
          <a href={DEVELOPER.url} {...external}>
            {DEVELOPER.url.replace(/^https?:\/\//, '')}
          </a>
          .
        </p>

        <PageCredits />
      </Column>
    </Page>
  )
}
