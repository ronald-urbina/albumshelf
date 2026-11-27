import type { ReactElement } from 'react'
import { ServerStyleSheet } from 'styled-components'

// Collects the styled-components CSS of each page vite-react-ssg prerenders,
// so it ships inside the page's HTML (see main.tsx).
//
// Not vite-react-ssg's own collector (vite-react-ssg/style-collectors/
// styled-components): vite.config.ts bundles styled-components into the SSR
// build (ssr.noExternal), while that collector imports the copy in
// node_modules. Two instances: its ServerStyleSheet never saw the app's
// styles and every page shipped with none. Imported from here, it's the
// same instance the components use.
//
// Only loaded by the prerender (main.tsx imports it dynamically), so
// ServerStyleSheet never runs in the browser.
export async function collectStyledComponents() {
  const sheet = new ServerStyleSheet()
  return {
    collect(app: ReactElement) {
      return sheet.collectStyles(app)
    },
    toString() {
      return sheet.getStyleTags()
    },
    cleanup() {
      sheet.seal()
    },
  }
}
