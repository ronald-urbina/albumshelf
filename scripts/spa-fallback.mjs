// Writes dist/spa.html, the page Firebase Hosting serves for routes that
// weren't prerendered (/albums/:albumId, and any unknown path). See the
// rewrite in firebase.json.
//
// It can't be a copy of index.html: vite-react-ssg hydrates whenever the
// root has data-server-rendered, and hydrating the home's markup on another
// route fails (React doesn't patch mismatched attributes such as styled-
// components class names). So this is index.html with the prerendered
// root emptied and its styles dropped: the client renders from scratch.

import { readFileSync, writeFileSync } from 'node:fs'

const source = new URL('../dist/index.html', import.meta.url)
const target = new URL('../dist/spa.html', import.meta.url)

const html = readFileSync(source, 'utf8')

// Everything from the prerendered root up to the SSG hash script: the
// markup and the router's hydration data, which sits inside the root.
const rootPattern =
  /<div id="root" data-server-rendered="true">[\s\S]*?(?=<script>window\.__VITE_REACT_SSG_HASH__)/

if (!rootPattern.test(html)) {
  console.error(
    '[spa-fallback] Prerendered root not found in dist/index.html. Did vite-react-ssg change its output?',
  )
  process.exit(1)
}

const shell = html
  .replace(rootPattern, '<div id="root"></div>\n')
  .replace(/<style[^>]*data-styled[^>]*>[\s\S]*?<\/style>/g, '')

writeFileSync(target, shell)
console.log('[spa-fallback] Wrote dist/spa.html')
