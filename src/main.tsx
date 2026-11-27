import { ViteReactSSG } from 'vite-react-ssg'
import App from './App'
import { HomePage } from './pages/HomePage'
import { AlbumViewPage } from './pages/AlbumViewPage'
import { AlbumDetailPage } from './pages/AlbumDetailPage'
import { CallbackPage } from './pages/CallbackPage'
import { ConnectPage } from './pages/ConnectPage'
import { PrivacyPage } from './pages/PrivacyPage'
import { NowPlayingPage } from './pages/NowPlayingPage'

export const createRoot = ViteReactSSG({
  routes: [
    {
      path: '/',
      element: <App />,
      children: [
        { index: true, element: <HomePage /> },
        { path: 'albums', element: <AlbumViewPage /> },
        { path: 'albums/:albumId', element: <AlbumDetailPage /> },
        { path: 'callback', element: <CallbackPage /> },
        { path: 'connect', element: <ConnectPage /> },
        { path: 'privacy', element: <PrivacyPage /> },
        { path: 'now-playing', element: <NowPlayingPage /> },
      ],
    },
  ],
}, undefined, {
  // Puts each page's styled-components CSS in its prerendered HTML.
  // Without it the HTML came with class names but no CSS at all, so the
  // first load showed an unstyled skeleton until the JS bundle ran and
  // injected the styles. The client then picks these styles up as it
  // hydrates (same class names), so nothing is injected twice. A dynamic
  // import: only the prerender calls it (see lib/ssrStyles.ts).
  getStyleCollector: () =>
    import('./lib/ssrStyles').then(({ collectStyledComponents }) => collectStyledComponents()),
})
