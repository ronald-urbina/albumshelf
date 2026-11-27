import type { ComponentProps } from 'react'
import styled from 'styled-components'
import { BackIcon } from '../Player/icons'
import { SquircleButton } from '../SquircleButton'

// The squircle tile with just the arrow, like the header's other icon
// buttons: used in the header (for the album page) and on the now-playing
// page. Icon only, so the label is the aria-label.
const StyledBackButton = styled(SquircleButton)`
  // Same icon size as the header's about button.
  svg {
    width: 20px;
    height: 20px;
  }
`

export function BackButton(props: Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <StyledBackButton type="button" aria-label="Back" title="Back" {...props}>
      <BackIcon />
    </StyledBackButton>
  )
}
