import { useEffect, useId, useState } from 'react'
import type { SubmitEvent } from 'react'
import styled from 'styled-components'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useRegisterHeaderBack } from '../context/HeaderBackContext'
import { CheckIcon, CopyIcon, ExternalLinkIcon, ShieldIcon } from '../components/Player/icons'
import { SiteCredits } from '../components/SiteCredits'
import { GITHUB_URL } from '../config/site'
import { redirectToSpotifyLogin } from '../lib/spotify/auth'
import {
  abbreviateClientId,
  getCustomClientId,
  isValidClientId,
  normalizeClientId,
  setCustomClientId,
} from '../lib/spotify/clientId'
import { SPOTIFY_REDIRECT_URI } from '../lib/spotify/config'
import { SPOTIFY_PERMISSIONS } from '../lib/spotify/permissions'

const DASHBOARD_URL = 'https://developer.spotify.com/dashboard'
const SPOTIFY_APPS_URL = 'https://www.spotify.com/account/apps/'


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

const Column = styled.div`
  width: 100%;
  max-width: 600px;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
`

const Title = styled.h1`
  font-size: ${({ theme }) => theme.font.size.xl};
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.1;
`

const Lead = styled.p`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.md};

  strong {
    color: ${({ theme }) => theme.color.text};
  }
`

// Big numbered circles joined by a line, so the setup reads as a short
// path. The numbers come from a CSS counter; role="list" on the <ol> keeps
// the list semantics that Safari's VoiceOver drops once list-style is none.
const STEP_SIZE = '40px'

const Steps = styled.ol`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
  counter-reset: step;
  list-style: none;
  font-size: ${({ theme }) => theme.font.size.md};

  > li {
    position: relative;
    display: grid;
    grid-template-columns: ${STEP_SIZE} minmax(0, 1fr);
    column-gap: ${({ theme }) => theme.space.md};
    counter-increment: step;
  }

  > li::before {
    content: counter(step);
    display: grid;
    place-items: center;
    width: ${STEP_SIZE};
    height: ${STEP_SIZE};
    border-radius: ${({ theme }) => theme.radius.pill};
    background: ${({ theme }) => theme.color.accent};
    color: #000000;
    font-size: ${({ theme }) => theme.font.size.lg};
    font-weight: 800;
  }

  // The line from each circle down to the next one.
  > li:not(:last-child)::after {
    content: '';
    position: absolute;
    left: calc(${STEP_SIZE} / 2 - 1px);
    top: calc(${STEP_SIZE} + ${({ theme }) => theme.space.xs});
    bottom: calc(-1 * ${({ theme }) => theme.space.lg} + ${({ theme }) => theme.space.xs});
    width: 2px;
    border-radius: 1px;
    background: ${({ theme }) => theme.color.border};
  }

  // Underlined, so the dashboard reads as a link at a glance.
  a {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: ${({ theme }) => theme.color.text};
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

// Nudged down so its first line sits level with the circle's number.
const StepBody = styled.div`
  min-width: 0;
  padding-top: ${({ theme }) => theme.space.sm};
`

const StepNote = styled.span`
  display: block;
  margin-top: ${({ theme }) => theme.space.xs};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};
`

// The URI has to match character for character, so it's shown whole (it
// wraps rather than scrolls) and copied with one click.
const CopyRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  margin-top: ${({ theme }) => theme.space.sm};
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.sm} ${theme.space.sm} ${theme.space.md}`};
  border: 1px solid ${({ theme }) => theme.color.glassBorder};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.glass};

  code {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: ${({ theme }) => theme.font.size.sm};
  }
`

// Copy (the redirect URI) and Forget my Client ID.
const SmallButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  flex-shrink: 0;
  padding: ${({ theme }) => `${theme.space.xs} ${theme.space.sm}`};
  border: 1px solid ${({ theme }) => theme.color.glassBorder};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: transparent;
  color: ${({ theme }) => theme.color.text};
  font-family: inherit;
  font-size: ${({ theme }) => theme.font.size.xs};
  font-weight: 700;

  &:hover {
    background: ${({ theme }) => theme.color.glass};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.color.accent};
    outline-offset: 2px;
  }
`

// Inside the last step, under its note.
const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
  margin-top: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => theme.space.lg};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.surfaceRaised};

  label {
    font-size: ${({ theme }) => theme.font.size.sm};
    font-weight: 700;
  }
`

const FieldRow = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.space.sm};

  @media (max-width: ${({ theme }) => theme.breakpoint.sm}) {
    flex-direction: column;
  }
`

const Input = styled.input`
  flex: 1;
  min-width: 0;
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  border: 1px solid ${({ theme }) => theme.color.glassBorder};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.background};
  color: ${({ theme }) => theme.color.text};
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: ${({ theme }) => theme.font.size.sm};

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.color.accent};
    outline-offset: 1px;
  }

  &[aria-invalid='true'] {
    border-color: ${({ theme }) => theme.color.danger};
  }
`

const SubmitButton = styled.button`
  flex-shrink: 0;
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.lg}`};
  border: none;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.accent};
  color: #000000;
  font-family: inherit;
  font-size: ${({ theme }) => theme.font.size.md};
  font-weight: 700;
  transition: background-color 0.15s ease, transform 0.1s ease;

  &:hover {
    background: ${({ theme }) => theme.color.accentHover};
    transform: scale(1.03);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.color.text};
    outline-offset: 2px;
  }
`

const FieldHint = styled.p<{ $error: boolean }>`
  color: ${({ theme, $error }) => ($error ? theme.color.danger : theme.color.textMuted)};
  font-size: ${({ theme }) => theme.font.size.xs};
`

const CurrentApp = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.sm};
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  border: 1px solid ${({ theme }) => theme.color.glassBorder};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.glass};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};

  code {
    color: ${({ theme }) => theme.color.text};
  }
`

// Pasting an ID into a site you just met can look like handing over an
// account, so this spells out what albumshelf never sees, what it can do,
// and how to take it all back. Open, not tucked away in a <details>.
const Trust = styled.section`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => theme.space.lg};
  border: 1px solid ${({ theme }) => theme.color.glassBorder};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.glass};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.sm};

  h2 {
    display: flex;
    align-items: center;
    gap: ${({ theme }) => theme.space.sm};
    color: ${({ theme }) => theme.color.text};
    font-size: ${({ theme }) => theme.font.size.lg};

    svg {
      color: ${({ theme }) => theme.color.accent};
    }
  }

  h3 {
    color: ${({ theme }) => theme.color.text};
    font-size: ${({ theme }) => theme.font.size.sm};
  }

  strong {
    color: ${({ theme }) => theme.color.text};
  }

  a {
    color: ${({ theme }) => theme.color.text};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const TrustList = styled.ul`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
  list-style: none;

  li {
    display: grid;
    grid-template-columns: 18px minmax(0, 1fr);
    gap: ${({ theme }) => theme.space.sm};
    align-items: start;
  }

  svg {
    margin-top: 1px;
    color: ${({ theme }) => theme.color.accent};
  }
`

const Permissions = styled.ul`
  margin-top: ${({ theme }) => theme.space.xs};
  padding-left: ${({ theme }) => theme.space.lg};
  list-style: disc;
`

const TrustLinks = styled.p`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.md};
`

const PageCredits = styled(SiteCredits)`
  margin-top: ${({ theme }) => theme.space.lg};
  padding-top: ${({ theme }) => theme.space.lg};
  border-top: 1px solid ${({ theme }) => theme.color.border};
`

export function ConnectPage() {
  const navigate = useNavigate()
  const { logout } = useAuth()
  const inputId = useId()
  const hintId = useId()
  const [value, setValue] = useState('')
  const [showError, setShowError] = useState(false)
  const [copied, setCopied] = useState(false)
  // Both read after mount: neither window nor localStorage exist in the
  // prerender, and reading them during render would break hydration.
  const [redirectUri, setRedirectUri] = useState('')
  const [currentClientId, setCurrentClientId] = useState<string | null>(null)
  useEffect(() => {
    setRedirectUri(SPOTIFY_REDIRECT_URI || `${window.location.origin}/callback`)
    setCurrentClientId(getCustomClientId())
  }, [])

  const isValid = isValidClientId(value)

  async function copyRedirectUri() {
    try {
      await navigator.clipboard.writeText(redirectUri)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard blocked (permissions, insecure context): the URI is on
      // screen to select by hand.
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!isValid) {
      setShowError(true)
      return
    }
    // Saved only once the login works (see exchangeCodeForTokens).
    void redirectToSpotifyLogin(normalizeClientId(value))
  }

  // Another account may have used it: logout also clears the cached
  // library, IndexedDB copy included.
  function forgetClientId() {
    setCustomClientId(null)
    logout()
    navigate('/', { replace: true })
  }

  // The app header's back button, like the album page's. A direct visit
  // (link from the README, a reload) has no history to go back to.
  useRegisterHeaderBack(() => {
    if (window.history.state?.idx > 0) navigate(-1)
    else navigate('/')
  })

  return (
    <Page>
      <Column>
        <Title>Use your own Spotify app</Title>
        <Lead>
          Spotify lets only a few invited accounts into albumshelf&apos;s app.
          Your own app takes two minutes and is free.{' '}
          <strong>It needs Spotify Premium.</strong>
        </Lead>

        {currentClientId && (
          <CurrentApp>
            <span>
              Using your app <code>{abbreviateClientId(currentClientId)}</code>
            </span>
            <SmallButton type="button" onClick={forgetClientId}>
              Forget my Client ID
            </SmallButton>
          </CurrentApp>
        )}

        <Steps role="list">
          <li>
            <StepBody>
              Create an app in the{' '}
              <a href={DASHBOARD_URL} target="_blank" rel="noopener noreferrer">
                Spotify Developer Dashboard
                <ExternalLinkIcon />
              </a>
              .
              <StepNote>Any name and description will do, like “albumshelf”.</StepNote>
            </StepBody>
          </li>
          <li>
            <StepBody>
              Add this <strong>Redirect URI</strong>:
              <CopyRow>
                <code>{redirectUri || '…'}</code>
                <SmallButton
                  type="button"
                  onClick={() => void copyRedirectUri()}
                  disabled={!redirectUri}
                >
                  {copied ? <CheckIcon /> : <CopyIcon />}
                  {copied ? 'Copied' : 'Copy'}
                </SmallButton>
              </CopyRow>
              <StepNote>It must match exactly.</StepNote>
            </StepBody>
          </li>
          <li>
            <StepBody>
              Check <strong>Web API</strong> and{' '}
              <strong>Web Playback SDK</strong>, then save.
            </StepBody>
          </li>
          <li>
            <StepBody>
              Paste the app&apos;s <strong>Client ID</strong> and log in.
              <StepNote>It&apos;s on your app&apos;s page, under Basic Information.</StepNote>
              <Form onSubmit={handleSubmit} noValidate>
                <label htmlFor={inputId}>Client ID</label>
                <FieldRow>
                  <Input
                    id={inputId}
                    value={value}
                    onChange={(event) => {
                      setValue(event.target.value)
                      setShowError(false)
                    }}
                    placeholder="32 characters"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    aria-invalid={showError && !isValid}
                    aria-describedby={hintId}
                  />
                  <SubmitButton type="submit">Log in with my app</SubmitButton>
                </FieldRow>
                <FieldHint id={hintId} $error={showError && !isValid} role={showError ? 'alert' : undefined}>
                  {showError && !isValid
                    ? 'A Client ID is 32 characters, 0–9 and a–f.'
                    : 'Saved only in this browser.'}
                </FieldHint>
              </Form>
            </StepBody>
          </li>
        </Steps>

        <Trust aria-labelledby="connect-trust-title">
          <h2 id="connect-trust-title">
            <ShieldIcon />
            Why this is safe
          </h2>
          <TrustList>
            <li>
              <CheckIcon />
              <span>
                <strong>Your password stays with Spotify.</strong> You log in on
                Spotify&apos;s own page (accounts.spotify.com), never here.
              </span>
            </li>
            <li>
              <CheckIcon />
              <span>
                <strong>A Client ID isn&apos;t a password.</strong> It only names
                your app, and Spotify still asks you to approve access.
              </span>
            </li>
            <li>
              <CheckIcon />
              <span>
                <strong>Never paste your Client secret,</strong> here or anywhere
                else. albumshelf doesn&apos;t need it and won&apos;t ask for it.
              </span>
            </li>
            <li>
              <CheckIcon />
              <span>
                <strong>No server.</strong> albumshelf runs in your browser: your
                login and library go only between it and Spotify.
              </span>
            </li>
            <li>
              <CheckIcon />
              <span>
                <strong>Undo it anytime.</strong> Remove albumshelf from{' '}
                <a href={SPOTIFY_APPS_URL} target="_blank" rel="noopener noreferrer">
                  your Spotify account&apos;s apps
                </a>
                , or use Forget my Client ID.
              </span>
            </li>
          </TrustList>
          <div>
            <h3>What albumshelf can do</h3>
            <Permissions>
              {SPOTIFY_PERMISSIONS.map((permission) => (
                <li key={permission}>{permission}</li>
              ))}
            </Permissions>
          </div>
          <TrustLinks>
            <Link to="/privacy">Privacy policy</Link>
            {GITHUB_URL && (
              <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                Source code
              </a>
            )}
          </TrustLinks>
        </Trust>
        <PageCredits />
      </Column>
    </Page>
  )
}
