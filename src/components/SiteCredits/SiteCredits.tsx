import styled from 'styled-components'
import { Link } from 'react-router-dom'
import { DEVELOPER, GITHUB_URL } from '../../config/site'

// Credits and the notices Spotify's Developer Terms and Design Guidelines
// ask of apps that show its content: say the content comes from Spotify,
// don't suggest Spotify endorses the app, credit its trademark. Album art
// belongs to its rights holders, and every album keeps its "Open in
// Spotify" link back. "compact" is the one-line version for the home.

const Wrapper = styled.div<{ $compact: boolean }>`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.font.size.xs};
  line-height: 1.5;
  text-align: ${({ $compact }) => ($compact ? 'center' : 'left')};

  a {
    color: ${({ theme }) => theme.color.text};
    font-weight: 700;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }
`

const Separator = styled.span`
  margin: 0 ${({ theme }) => theme.space.xs};
  opacity: 0.6;
`

interface SiteCreditsProps {
  compact?: boolean
  className?: string
}

export function SiteCredits({ compact = false, className }: SiteCreditsProps) {
  const madeBy = (
    <>
      Made by{' '}
      <a href={DEVELOPER.url} target="_blank" rel="noopener noreferrer">
        {DEVELOPER.name}
      </a>
      {GITHUB_URL && (
        <>
          <Separator aria-hidden="true">·</Separator>
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
        </>
      )}
      <Separator aria-hidden="true">·</Separator>
      <Link to="/privacy">Privacy</Link>
    </>
  )

  if (compact) {
    return (
      <Wrapper $compact className={className}>
        <p>
          {madeBy}
          <Separator aria-hidden="true">·</Separator>
          Data and artwork from Spotify. Not affiliated with Spotify.
        </p>
      </Wrapper>
    )
  }

  return (
    <Wrapper $compact={false} className={className}>
      <p>{madeBy}</p>
      <p>
        Album data and artwork are provided by Spotify through its Web API.
        Artwork and recordings belong to their respective rights holders.
      </p>
      <p>
        albumshelf isn&apos;t affiliated with, endorsed or sponsored by
        Spotify. Spotify is a trademark of Spotify AB.
      </p>
    </Wrapper>
  )
}
