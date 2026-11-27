# Desarrollo

Cómo correr albumshelf en tu máquina y cómo está armado. Para publicarlo, ver [DEPLOY.md](DEPLOY.md).

## Puesta en marcha

Necesita Node 20.19+ o 22.12+ (lo exige Vite 8).

1. Creá una app en el [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), marcá **Web API** y **Web Playback SDK**, y agregá esta Redirect URI:
   ```
   http://127.0.0.1:5173/callback
   ```
2. Copiá las variables de entorno y completá el Client ID de tu app:
   ```sh
   cp .env.example .env.local
   ```
   ```
   VITE_SPOTIFY_CLIENT_ID=tu_client_id
   VITE_SPOTIFY_REDIRECT_URI=http://127.0.0.1:5173/callback
   ```
3. Instalá y levantá el servidor de desarrollo:
   ```sh
   npm install
   npm run dev
   ```
   Abrí `http://127.0.0.1:5173`. Tiene que ser `127.0.0.1`, no `localhost`: Spotify solo acepta redirecciones `http://` a direcciones loopback. El puerto es fijo (`strictPort`) para que coincida con la Redirect URI.

La autenticación es Authorization Code con PKCE, toda en el navegador: no hace falta backend ni client secret. Como sos el dueño de la app, entrás sin agregarte en User Management. Otras cuentas sí necesitan estar ahí (máximo 5).

## Permisos (scopes)

Se definen en `src/lib/spotify/config.ts`:

| Scope | Para qué |
| --- | --- |
| `user-library-read` | Leer los álbumes guardados y si cada tema está guardado |
| `user-library-modify` | Guardar y quitar temas |
| `user-read-private`, `user-read-email` | Nombre y foto del perfil. El Web Playback SDK exige los dos. Desde febrero de 2026, Spotify ya no devuelve el plan (`product`) a las apps en Development Mode |
| `streaming` | Reproducir en el navegador con el Web Playback SDK |
| `user-read-playback-state`, `user-modify-playback-state` | Ver y controlar la reproducción en cualquier dispositivo Connect, y listar los dispositivos disponibles |

Si se agrega un scope, los tokens que ya existen no lo tienen y esas llamadas devuelven 403 hasta que el usuario cierra sesión y vuelve a entrar. Además, hay que describirlo en `src/lib/spotify/permissions.ts`, que es la lista que muestran `/connect` y `/privacy`.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en `127.0.0.1:5173` (Vite solo, sin SSR) |
| `npm run dev:ssr` | Igual, pero prerenderizando como el build (`vite-react-ssg dev`). Sirve para probar el SSR. Hay que reiniciarlo después de agregar o sacar styled components, porque si no la hidratación falla |
| `npm run dev:network` | Igual que `dev`, pero accesible desde la red local |
| `npm run build` | Chequeo de tipos, build estático en `dist/` y `dist/spa.html` para las rutas sin prerender |
| `npm run preview` | Sirve el build |
| `npm run lint` | Oxlint |
| `npm run deploy` | `build` y después `firebase deploy --only hosting` (ver [DEPLOY.md](DEPLOY.md)) |
| `npm run demo:build` | Genera la biblioteca de la demo (ver abajo) |

No hay tests. Para verificar cambios se usan `npx tsc -b` y `npm run lint`. Lint muestra algunos warnings de `only-export-components` en los contexts y en `AlbumTypeFilter`: son esperables, porque esos archivos exportan el provider junto con su hook.

**No corras `npm run build` con `npm run dev` levantado:** el build reescribe `dist/` y `.vite-react-ssg-temp/` y desestabiliza el servidor.

## La demo

La biblioteca que ve quien entra sin sesión está en `src/data/demo-library.json` y se commitea. Se genera a mano:

1. Editá `scripts/demo-albums.txt`: un álbum por línea, en el orden del coverflow. Puede ser `Artista — Álbum` (lo busca con la API) o la URL de Spotify del álbum, para fijar una edición exacta.
2. Poné en `.env.local` `SPOTIFY_CLIENT_SECRET` (el de tu app, desde el Dashboard). Alternativamente, `SPOTIFY_ACCESS_TOKEN` con el `accessToken` que guarda albumshelf en `localStorage` mientras estás logueado. El secret solo lo usa el script en tu máquina: la app sigue sin secret.
3. Corré `npm run demo:build`. Al final avisa qué líneas no encontró.

Las páginas leen la demo con las mismas formas que la Web API. `useLibrary()` elige la fuente según haya sesión o no, y la demo usa query keys con prefijo `demo`, así que nunca se mezcla con la caché real ni se guarda en IndexedDB. El JSON se carga con `import()`, así que las páginas con sesión no lo descargan. Como en un top no existe "cuándo lo guardaste", el `added_at` es sintético y respeta el orden de la lista.

## Caché

- La lista del coverflow (query `savedAlbums`) se guarda en IndexedDB durante 7 días, con las páginas tal como las devuelve `/me/albums`. Si algún día se transforma lo que devuelve esa query, hay que agregar un `buster` en `persistOptions` (en `App.tsx`) para descartar las cachés viejas.
- Se considera vigente 5 minutos. Además, al volver a la app (o al entrar al coverflow, cuando la lista ya cargó) se pide un solo álbum para ver si algo cambió. Si el total o el álbum más reciente no coinciden con la caché, se recarga la lista entera.

## Probar en el celular

`dev:network` sirve la app en la IP local, pero el login no funciona ahí: Spotify rechaza una Redirect URI `http://` que no sea loopback, y el navegador no expone `crypto.subtle` (que usa PKCE) fuera de HTTPS. Hay dos opciones:

- **Hacer un deploy** (ver [DEPLOY.md](DEPLOY.md)). Es lo más simple.
- **Un túnel HTTPS**, por ejemplo con ngrok:
  1. Reservá un dominio estático gratuito en ngrok y agregá `https://<tu-dominio>/callback` como Redirect URI en Spotify.
  2. Poné esa URL en `VITE_SPOTIFY_REDIRECT_URI` y reiniciá `npm run dev`.
  3. Agregá el dominio a `server.allowedHosts` en `vite.config.ts` (por ejemplo `'.ngrok-free.app'`).
  4. Levantá el túnel: `ngrok http --url=<tu-dominio> 127.0.0.1:5173`.

## PWA

Lo que permite instalarla como app está en `public/`: `manifest.webmanifest`, los íconos de `public/icons/` (192 y 512 px, uno *maskable* para Android y el `apple-touch-icon` de 180 px) y `favicon.svg`. Los metadatos de iOS están en `index.html`.

No hay service worker, a propósito: Chrome y Safari permiten instalar sin él, y la app necesita conexión igual, por Spotify y las portadas.

## Estructura

```
docs/                 esta documentación (FEATURES, DEVELOPMENT, DEPLOY, ROADMAP)
firebase.json         Firebase Hosting: cleanUrls, caché y rewrite a spa.html
scripts/
  build-demo-library.mjs  genera la demo (npm run demo:build) a partir de demo-albums.txt
  spa-fallback.mjs        genera dist/spa.html al final del build
src/
  main.tsx            rutas (vite-react-ssg) y CSS de styled-components en el prerender
  App.tsx             providers y layout: header, área de la ruta, reproductor
  pages/              Home (intro + demo), AlbumView (coverflow), AlbumDetail, NowPlaying,
                      Connect (Client ID propio), Callback, Privacy
  components/         AlbumGrid, LibraryCoverflow, Album, AlbumDetails, Header, Player,
                      DevicePicker, LoginCta, OpenInSpotifyLink, SiteCredits, Logo, ...
  context/            Auth, Player, AlbumTransition (Flip entre rutas), CoverflowOpener, HeaderBack
  hooks/              useLibrary (Spotify o demo), dado, animaciones del coverflow, Flip,
                      virtualización, drag-scroll, chrome que se esconde al scrollear
  config/site.ts      créditos del desarrollador y link al repo
  lib/spotify/        auth PKCE, Client ID (propio o del deploy), permisos, tokens,
                      cliente de la Web API, tipos, SDK de reproducción
  lib/demo/           sirve la biblioteca empaquetada con las formas de la Web API
  lib/                timeline (orden), formato, persistencia de la caché, ssrStyles
  data/               demo-library.json (generado con npm run demo:build)
  styles/             tema y estilos globales
```

Las decisiones técnicas finas (por qué el snap va en el slot y no en la portada, cómo se coordina el Flip con el scroll, etc.) están comentadas en el código, junto a cada bloque.
