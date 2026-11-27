import { useEffect, useRef } from 'react'
import styled from 'styled-components'
import { usePlayer } from '../../context/PlayerContext'
import { DeviceIcon } from '../Player/icons'

// Asked when a play finds several Spotify Connect devices and none playing
// (see PlayerContext's devicePick), typically on a phone, where this
// browser can't play itself: the Spotify app on the phone, a computer, a
// speaker… A native modal <dialog>, like the header's About.
const Dialog = styled.dialog`
  // The global reset zeroes every margin, which also undoes the margin:
  // auto a modal dialog is centered with (as in the header's About).
  margin: auto;
  width: min(360px, calc(100vw - 32px));
  padding: ${({ theme }) => theme.space.lg};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.surfaceRaised};
  color: ${({ theme }) => theme.color.text};

  &::backdrop {
    background: rgba(0, 0, 0, 0.6);
  }

  h2 {
    margin-bottom: ${({ theme }) => theme.space.xs};
    font-size: ${({ theme }) => theme.font.size.lg};
  }

  p {
    margin-bottom: ${({ theme }) => theme.space.md};
    color: ${({ theme }) => theme.color.textMuted};
    font-size: ${({ theme }) => theme.font.size.sm};
  }
`

const List = styled.ul`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  margin-bottom: ${({ theme }) => theme.space.md};
  list-style: none;
`

const DeviceButton = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  width: 100%;
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  border: 1px solid ${({ theme }) => theme.color.glassBorder};
  border-radius: ${({ theme }) => theme.radius.md};
  background: transparent;
  color: ${({ theme }) => theme.color.text};
  font-size: ${({ theme }) => theme.font.size.md};
  text-align: left;

  &:hover,
  &:focus-visible {
    background: ${({ theme }) => theme.color.surfaceHover};
    outline: none;
  }

  span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

const CancelButton = styled.button`
  padding: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: transparent;
  color: ${({ theme }) => theme.color.text};
  font-size: ${({ theme }) => theme.font.size.sm};
`

export function DevicePicker() {
  const { devicePick, pickDevice, cancelDevicePick } = usePlayer()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const isOpen = devicePick !== null

  // Opened and closed from the player's state, so a pick resolved elsewhere
  // (the devices vanished, a logout) also closes it.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (isOpen && !dialog.open) dialog.showModal()
    if (!isOpen && dialog.open) dialog.close()
  }, [isOpen])

  return (
    // Escape and the Cancel button both end up here.
    <Dialog ref={dialogRef} aria-labelledby="device-picker-title" onClose={cancelDevicePick}>
      <h2 id="device-picker-title">Play on</h2>
      <p>Choose where Spotify plays the album.</p>
      <List>
        {devicePick?.map((device) => (
          <li key={device.id}>
            <DeviceButton type="button" onClick={() => pickDevice(device.id)}>
              <DeviceIcon type={device.type} />
              <span>{device.name}</span>
            </DeviceButton>
          </li>
        ))}
      </List>
      <form method="dialog">
        <CancelButton type="submit">Cancel</CancelButton>
      </form>
    </Dialog>
  )
}
