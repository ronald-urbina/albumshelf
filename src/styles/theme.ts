export const theme = {
  color: {
    background: '#0a0a0a',
    surface: '#121212',
    surfaceRaised: '#181818',
    surfaceHover: '#242424',
    border: '#2a2a2a',
    text: '#ffffff',
    textMuted: '#a7a7a7',
    accent: '#1db954',
    accentHover: '#1ed760',
    // Form errors.
    danger: '#f15e6c',
    glass: 'rgba(255, 255, 255, 0.06)',
    glassBorder: 'rgba(255, 255, 255, 0.16)',
    glassStrong: 'rgba(10, 10, 10, 0.55)',
  },
  space: {
    xs: '4px',
    sm: '8px',
    md: '16px',
    lg: '24px',
    xl: '40px',
    xxl: '64px',
  },
  radius: {
    sm: '4px',
    md: '8px',
    lg: '12px',
    pill: '999px',
  },
  font: {
    family: "'Circular Std', 'Helvetica Neue', Helvetica, Arial, sans-serif",
    size: {
      xs: '0.75rem',
      sm: '0.875rem',
      md: '1rem',
      lg: '1.25rem',
      xl: '2rem',
      xxl: '3rem',
    },
  },
  // Phones held sideways: wide enough for the desktop layout, but with
  // little height, so header, player and coverflow go compact.
  // `mobile` is the portrait layout: narrow, *and not* sideways. A plain
  // (max-width: 768px) also caught sideways phones, which are often under
  // 768px: an iPhone 13's landscape viewport is ~750px, because Safari
  // keeps the notch's safe areas out of it, and an iPhone SE's is 667px.
  // Both got the portrait layout instead of the sideways one.
  // `notMobile` is its exact opposite (desktop, tablets, sideways phones).
  query: {
    shortLandscape: '(orientation: landscape) and (max-height: 500px)',
    mobile:
      '(max-width: 768px) and (orientation: portrait), (max-width: 768px) and (min-height: 501px)',
    notMobile: '(min-width: 769px), (orientation: landscape) and (max-height: 500px)',
  },
  breakpoint: {
    sm: '480px',
    md: '768px',
    lg: '1024px',
    xl: '1280px',
  },
} as const

export type Theme = typeof theme
