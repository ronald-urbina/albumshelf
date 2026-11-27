import {
  Airplay,
  Album,
  ArrowLeft,
  Check,
  Copy,
  OpenNewWindow,
  ShieldCheck,
  DiceFive,
  Heart,
  HeartSolid,
  InfoCircle,
  Laptop,
  LogOut,
  PauseSolid,
  PlaySolid,
  SkipNextSolid,
  SkipPrevSolid,
  SmartphoneDevice,
  SoundHigh,
  SoundOff,
  Spotify,
  Tv,
  Xmark,
} from 'iconoir-react'

// Iconoir (https://iconoir.com) behind the app's own names, so call sites
// don't depend on the library. Every icon draws in currentColor and is
// decorative — the buttons around them carry the accessible labels.
const SIZE = 22

export function PreviousIcon() {
  return <SkipPrevSolid width={SIZE} height={SIZE} aria-hidden="true" />
}

export function NextIcon() {
  return <SkipNextSolid width={SIZE} height={SIZE} aria-hidden="true" />
}

export function PlayIcon() {
  return <PlaySolid width={SIZE} height={SIZE} aria-hidden="true" />
}

export function PauseIcon() {
  return <PauseSolid width={SIZE} height={SIZE} aria-hidden="true" />
}

export function VolumeIcon({ muted }: { muted: boolean }) {
  const Glyph = muted ? SoundOff : SoundHigh
  return <Glyph width={SIZE} height={SIZE} aria-hidden="true" />
}

export function HeartIcon({ filled }: { filled: boolean }) {
  const Glyph = filled ? HeartSolid : Heart
  return <Glyph width={SIZE} height={SIZE} aria-hidden="true" />
}

// Spotify Connect device kinds, collapsed to a few shapes.
export function DeviceIcon({ type }: { type: string }) {
  const kind = type.toLowerCase()
  const Glyph =
    kind === 'smartphone' || kind === 'tablet'
      ? SmartphoneDevice
      : kind === 'computer'
        ? Laptop
        : kind === 'tv'
          ? Tv
          : Airplay
  return <Glyph width={14} height={14} aria-hidden="true" />
}

export function AlbumIcon() {
  return <Album width={16} height={16} aria-hidden="true" />
}

export function BackIcon() {
  return <ArrowLeft width={16} height={16} aria-hidden="true" />
}

export function InfoIcon() {
  return <InfoCircle width={20} height={20} aria-hidden="true" />
}

export function LogoutIcon() {
  return <LogOut width={16} height={16} aria-hidden="true" />
}

// Picks a random album (header).
export function DiceIcon() {
  return <DiceFive width={20} height={20} aria-hidden="true" />
}

// "Open in Spotify" links.
export function SpotifyIcon() {
  return <Spotify width={20} height={20} aria-hidden="true" />
}

// Copy-to-clipboard buttons, and their confirmation.
export function CopyIcon() {
  return <Copy width={18} height={18} aria-hidden="true" />
}

export function CheckIcon() {
  return <Check width={18} height={18} aria-hidden="true" />
}

// Closes dialogs.
export function CloseIcon() {
  return <Xmark width={20} height={20} aria-hidden="true" />
}

// Trust notes on /connect.
export function ShieldIcon() {
  return <ShieldCheck width={22} height={22} aria-hidden="true" />
}

// Links that open in a new tab (the Spotify Developer Dashboard).
export function ExternalLinkIcon() {
  return <OpenNewWindow width={14} height={14} aria-hidden="true" />
}
