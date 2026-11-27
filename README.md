# albumshelf

Tus álbumes guardados de Spotify, en un estante que recorrés portada por portada ("Meet your collection again"). Antes se llamaba albumwall. Iniciás sesión con tu cuenta de Spotify, recorrés tu biblioteca como un coverflow, abrís un álbum para ver sus temas y lo reproducís desde el navegador o en otro dispositivo de Spotify.

**Estado:** primera versión. Es un experimento, no un producto. Está publicada en **https://albumshelf-app.web.app** (Firebase Hosting). Sin sesión se ve la demo, y con sesión hace falta Spotify Premium y una app propia de Spotify (ver [Publicar](#publicar)).

## Por qué existe

albumshelf es un ejercicio de interfaz y de integración con la Web API de Spotify. La idea es mostrar una colección de álbumes de una forma más creativa y divertida que una lista, y que eso invite a escuchar álbumes enteros en vez de temas sueltos. Por eso la portada está en el centro de todo: se recorre como un coverflow, vuela entre pantallas y la reproducción arranca desde el álbum.

No es un cliente completo de Spotify. No hay búsqueda, playlists ni recomendaciones, y la app no tiene backend.

## Qué hace

- **Home con demo** (`/`): una pantalla, sin scroll. Arriba hay una franja con qué es albumshelf, el botón verde **Log in with Spotify** y el aviso de que hace falta Spotify Premium. En el resto de las páginas, ese botón está en el header. Abajo está el coverflow real con una biblioteca de demo. Sin sesión se puede usar toda la app sobre esa demo: el coverflow, el dado, los filtros y la página de cada álbum con el Flip. Lo único que no se puede es reproducir (aparece Open in Spotify) ni guardar temas (los botones de guardar no aparecen, porque sin biblioteca estarían todos vacíos). Con sesión, `/` lleva directo a `/albums`. En mobile, al primer scroll la intro se colapsa y el botón de login pasa al header. No se guarda en ningún lado: al recargar vuelve a aparecer. Con el celular de costado, la intro va a la izquierda del primer disco, en el espacio libre, así el coverflow tiene su alto final desde el principio. Además, el header y el footer se esconden mientras scrolleás el coverflow y vuelven al frenar. Los créditos pasan al final de la lista, debajo del último disco, y el botón de info repite el texto de la intro. En desktop la intro y los créditos se quedan donde están.
- **Coverflow de la biblioteca** (`/albums`): carrusel horizontal (vertical en mobile) con la portada enfocada al centro. Las demás se inclinan en 3D con un brillo difuminado detrás. En desktop se recorre arrastrando con el mouse o con la rueda, que mueve el carrusel de costado y al frenar se acomoda en el disco más cercano. Al volver al coverflow (con el botón de volver de la app, el botón atrás del navegador, el gesto de iOS o desde el logo) queda centrado el último disco que estabas viendo. Se recuerda por id del álbum, no por posición del scroll, así no falla si cambia el tamaño o la orientación. Se guarda en memoria y en `sessionStorage` (`albumwall:coverflow_position`), así sobrevive a una recarga en el medio (Chrome descarga pestañas en segundo plano e iOS cierra las web apps ancladas), y se borra al cerrar la pestaña. Carga páginas a medida que te acercás al final, solo monta las portadas visibles y guarda la lista en IndexedDB para mostrarla al instante al recargar.
- **Filtro por tipo**: Todos / Álbumes / Singles y EPs, guardado en la URL (`?type=`).
- **Orden por fecha de guardado**: los álbumes van del agregado más reciente al más antiguo.
- **Reproducir álbum**: en la página de un álbum, antes de la lista de temas, hay un botón redondo de play como el de Spotify (en el verde de la app), con **Open in Spotify** al lado. Arranca desde el primer tema, y si el álbum ya está sonando pasa a ser pausa. Sin Premium (cuando el navegador no puede reproducir temas completos), queda solo **Open in Spotify**, destacado.
- **Detalle del álbum** (`/albums/:albumId`): la portada vuela desde el carrusel (GSAP Flip) y vuelve al salir. Con el celular de costado, la portada queda fija a la izquierda mientras scrolleás los temas, y el título y los datos pasan arriba de la lista. Arriba del título dice el tipo de lanzamiento: Album, Single, EP o Compilation. Spotify no tiene un tipo EP en la Web API (los devuelve como `single`), así que la app aplica la regla de Spotify for Artists: 4 a 6 temas, o 1 a 3 si alguno dura 10 minutos o más, es EP (`formatReleaseType` en `lib/format.ts`). Antes del nombre del artista hay un avatar redondo con su foto (`GET /artists/{id}`, porque el álbum no trae las imágenes del artista). Muestra todos los temas (pagina más allá de los 50 que devuelve Spotify por pedido, y agrupa por disco con "Disc 1", "Disc 2" cuando hay más de uno), la duración y los datos del lanzamiento, y permite dar like a cada tema. Si los créditos © y ℗ dicen lo mismo, aparecen en una sola línea. El botón **Open in Spotify** abre el álbum en la app de Spotify si está instalada, y si no en la web. En el celular lo resuelve el sistema (el link de `open.spotify.com` abre la app). En la compu primero prueba `spotify:album:…`, y si en ~1,2 s la ventana no pierde el foco, abre la web en otra pestaña. Si el navegador no puede reproducir nada, el botón pasa a ser el principal y un aviso explica por qué.
- **Álbum al azar**: el dado del header abre la página de un álbum elegido al azar entre todos los guardados, no solo los que el coverflow ya cargó. Prefiere álbumes completos antes que singles o EPs, y nunca repite el que estás viendo. Si estás en el coverflow y el álbum elegido ya está cargado, primero el carrusel se desliza hasta él y después se abre con la animación de siempre. Si todavía no se cargó, se abre directo.
- **Reproductor**: una barra flotante abajo y una pantalla completa (`/now-playing`). Tiene tres modos:
  - `premium`: temas completos en el navegador con el Web Playback SDK (requiere Spotify Premium).
  - `preview`: clips de 30 s con un `<audio>` local.
  - `remote`: muestra y controla lo que suena en otro dispositivo Spotify Connect (celular, app de escritorio, parlante), con la opción de pasarlo a este navegador.
  - **En el celular**, donde el navegador no puede reproducir, el play manda el álbum a la app de Spotify abierta en el teléfono (o a otro dispositivo disponible) y lo controla desde albumshelf. Si hay un solo dispositivo disponible lo usa directo, y si hay varios pregunta cuál. No hace falta que esté sonando algo: alcanza con tener la app de Spotify abierta. Requiere Premium, y si la cuenta no lo tiene, queda Open in Spotify.
- **Reproductor con el celular de costado**: la barra se reduce a un mini reproductor en la esquina inferior derecha, con la portada, el nombre del tema y play/pausa. Flota encima del coverflow sin quitarle alto. Tocándolo se abre el reproductor completo.
- **Responsive**: desktop, mobile y celulares en horizontal (con un layout compacto propio).

## Stack

- React 19 + TypeScript, con Vite 8 y [vite-react-ssg](https://github.com/Daydreamer-riri/vite-react-ssg). Las páginas se prerenderizan en el build con su CSS de styled-components incluido (`src/lib/ssrStyles.ts`), así la primera carga se ve con estilos desde el principio y no como un esqueleto en blanco.
- React Router 6.
- styled-components 6, con un tema en `src/styles/theme.ts`.
- TanStack Query para los datos de Spotify, persistido en IndexedDB con `idb-keyval`.
- TanStack Virtual, GSAP (Flip) e iconos de Iconoir.
- Oxlint.

## Puesta en marcha

1. Creá una app en el [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) y agregá esta Redirect URI:
   ```
   http://127.0.0.1:5173/callback
   ```
   Mientras la app esté en *Development Mode*, solo pueden entrar las cuentas que agregues en **User Management**.
2. Copiá las variables de entorno y completá el Client ID:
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

La autenticación es Authorization Code con PKCE, toda en el navegador: no hace falta backend ni client secret.

### Permisos (scopes)

Se definen en `src/lib/spotify/config.ts`:

| Scope | Para qué |
| --- | --- |
| `user-library-read` | Leer los álbumes guardados y si cada tema tiene like |
| `user-library-modify` | Dar y quitar like a un tema |
| `user-read-private`, `user-read-email` | Nombre y foto del perfil. El Web Playback SDK exige los dos. Desde febrero de 2026 Spotify ya no devuelve el plan (`product`) a las apps en Development Mode, así que no sirven para saber si la cuenta es Premium (ver [Limitaciones](#limitaciones-conocidas)) |
| `streaming` | Reproducir en el navegador con el Web Playback SDK |
| `user-read-playback-state`, `user-modify-playback-state` | Ver y controlar la reproducción en cualquier dispositivo Connect |

Si se agrega un scope, los tokens que ya existen no lo tienen y esas llamadas devuelven 403 hasta que el usuario cierra sesión y vuelve a entrar. Además, hay que describirlo en `src/lib/spotify/permissions.ts`, que es la lista que muestran `/connect` y `/privacy`.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en `127.0.0.1:5173` (Vite solo, sin SSR) |
| `npm run dev:ssr` | Igual, pero prerenderizando como el build (`vite-react-ssg dev`). Sirve para probar el SSR. Hay que reiniciarlo después de agregar o sacar styled components, porque si no la hidratación falla |
| `npm run dev:network` | Igual, pero accesible desde la red local |
| `npm run build` | Chequeo de tipos (`tsc -b`), build estático en `dist/` y `dist/spa.html` para las rutas sin prerender (ver [Publicar](#publicar)) |
| `npm run preview` | Sirve el build |
| `npm run lint` | Oxlint |
| `npm run deploy` | `build` y después `firebase deploy --only hosting` |
| `npm run demo:build` | Genera `src/data/demo-library.json` a partir de `scripts/demo-albums.txt` (ver [La demo](#la-demo)) |

No hay tests. Para verificar cambios se usan `npx tsc -b` y `npm run lint`. Lint muestra algunos warnings de `only-export-components` en los contexts y en `AlbumTypeFilter`: son esperables, porque esos archivos exportan el provider junto con su hook. No corras `npm run build` con `npm run dev` levantado, porque el build reescribe `dist/` y `.vite-react-ssg-temp/` y desestabiliza el servidor.

## Instalar como app (PWA)

albumshelf se puede agregar a la pantalla de inicio del celular y abre como una app, a pantalla completa y sin la barra del navegador.

- **Android (Chrome):** menú ⋮ → **Instalar app** (o "Agregar a la pantalla principal").
- **iPhone (Safari):** botón Compartir → **Agregar a inicio**.

Lo que lo hace posible está en `public/`: `manifest.webmanifest`, los íconos de `public/icons/` (192 y 512 px, uno *maskable* para Android y el `apple-touch-icon` de 180 px) y `favicon.svg`. Los metadatos de iOS están en `index.html`. Los íconos salen del ícono del logo, en verde lima sobre fondo oscuro.

No hay service worker, a propósito: Chrome y Safari ya permiten instalar sin él, y la app necesita conexión igual, por Spotify y las portadas. La instalación requiere HTTPS, así que en producción funciona sola. En `127.0.0.1` también se puede probar, porque los navegadores tratan localhost como seguro.

## La demo

La biblioteca que ve quien entra sin sesión está en `src/data/demo-library.json` y se commitea. Se genera a mano:

1. Editá `scripts/demo-albums.txt`: un álbum por línea, en el orden del coverflow. Puede ser `Artista — Álbum` (lo busca con la API) o la URL de Spotify del álbum, para fijar una edición exacta.
2. Poné en `.env.local` `SPOTIFY_CLIENT_SECRET` (el de tu app, desde el Dashboard). Alternativamente, `SPOTIFY_ACCESS_TOKEN` con el `accessToken` que guarda albumshelf en `localStorage` mientras estás logueado. El secret solo lo usa el script en tu máquina: la app sigue sin secret.
3. Corré `npm run demo:build`. Al final avisa qué líneas no encontró.

Las páginas leen la demo con las mismas formas que la Web API. `useLibrary()` elige la fuente según haya sesión o no, y la demo usa query keys con prefijo `demo`, así que nunca se mezcla con la caché real ni se guarda en IndexedDB. El JSON se carga con `import()`, así que las páginas con sesión no lo descargan. Como en un top no existe "cuándo lo guardaste", el `added_at` es sintético y respeta el orden de la lista.

## Caché

La lista del coverflow (query `savedAlbums`) se guarda en IndexedDB durante 7 días. Se guardan las páginas tal como las devuelve `/me/albums`, `added_at` incluido, así que el orden funciona también con una caché anterior a esta función, sin migración ni cambio de versión. Si algún día se transforma lo que devuelve esa query, hay que agregar un `buster` en `persistOptions` (en `App.tsx`) para descartar las cachés viejas. Al volver a la app (o al entrar al coverflow) se pide un solo álbum para ver si algo cambió: si el total o el álbum más reciente no coinciden con la caché, se recarga la lista. Así, un disco que guardaste en Spotify aparece primero apenas volvés, sin esperar los 5 minutos de vigencia y sin recargar todas las páginas cada vez. Si estabas mirando otro disco, el carrusel se queda en ese y no salta.

## Probar en el celular

`dev:network` sirve la app en la IP local, pero el login no funciona ahí. Spotify rechaza una Redirect URI `http://` que no sea loopback, y el navegador no expone `crypto.subtle` (que usa PKCE) fuera de HTTPS. La solución es un túnel HTTPS, por ejemplo con ngrok:

1. Reservá un dominio estático gratuito en ngrok y agregá `https://<tu-dominio>/callback` como Redirect URI en Spotify.
2. Poné esa URL en `VITE_SPOTIFY_REDIRECT_URI` y reiniciá `npm run dev`.
3. Agregá el dominio a `server.allowedHosts` en `vite.config.ts` (por ejemplo `'.ngrok-free.app'`).
4. Levantá el túnel: `ngrok http --url=<tu-dominio> 127.0.0.1:5173`.

El Web Playback SDK no funciona en navegadores móviles. En el celular podés recorrer la biblioteca y controlar otro dispositivo, pero no reproducir temas completos en el propio navegador.

## Limitaciones conocidas

- **Premium**: el modo `premium` y el control de otros dispositivos requieren una cuenta Premium. Desde febrero de 2026 `GET /me` ya no devuelve `product` a las apps en Development Mode, así que la app no sabe de antemano si la cuenta es Premium. Intenta conectar el Web Playback SDK, y si responde `account_error` la trata como gratuita.
- **Previews**: Spotify devuelve `preview_url: null` en la mayoría de los temas para las apps nuevas. En la práctica, una cuenta gratuita no puede reproducir nada en la app y le queda **Open in Spotify**.
- **Development Mode**: hay un máximo de 5 usuarios, cargados a mano en **User Management**, y el dueño de la app necesita Premium (ver [Publicar](#publicar)).
- **Scopes nuevos**: requieren volver a iniciar sesión (ver [Permisos](#permisos-scopes)).
- **Solo álbumes guardados**: la app lee `/me/albums`. En Spotify, guardar un lanzamiento (el "+" de la página del álbum o del single) y darle like a una canción (el "+" o el corazón del tema) son dos bibliotecas independientes: guardar un álbum no le da like a sus temas, y darle like a todos los temas no guarda el álbum. Un single al que solo le diste like al tema queda en "Canciones que te gustan" y **no aparece** en albumshelf, ni en el filtro Singles and EPs. Para verlo, hay que guardarlo desde la página del lanzamiento. Mostrar también esos singles se evaluó y quedó afuera de esta versión, porque obliga a recorrer todas las canciones guardadas y combinar dos listas.
- **Aviso de seguridad pendiente en React Router**: `npm audit` marca una redirección abierta en React Router 6. El arreglo está recién en la versión 7, y `vite-react-ssg` depende de la 6. En esta app no se puede explotar, porque solo navega a rutas propias armadas con ids de Spotify y nunca a una URL que venga de afuera. Se resuelve el día que vite-react-ssg pase a React Router 7.
- **Reproducir en el celular**: el Web Playback SDK no funciona en navegadores móviles. El play manda el álbum a la app de Spotify abierta en el teléfono (o a otro dispositivo), así que tiene que estar abierta.

## Publicar

### El sitio: Firebase Hosting

El build es estático y se publica en Firebase Hosting. La configuración ya está en el repo:

- **`firebase.json`**: sirve `dist/` con `cleanUrls` (`/connect` → `connect.html`), cachea `assets/` por un año porque los nombres llevan hash, y todo lo demás va con `no-cache`. La regla de `no-cache` es `**` y no `*.html`, porque con `cleanUrls` las URLs (`/`, `/albums`) no terminan en `.html`. Si el HTML quedara en caché, después de un deploy pediría assets que Firebase ya borró y la página se rompería. Todo lo que no existe como archivo (`/albums/:albumId` y cualquier ruta desconocida) se reescribe a `/spa.html`.
- **`dist/spa.html`**: lo genera `scripts/spa-fallback.mjs` al final de `npm run build`. Es `index.html` con el prerender vaciado. No sirve una copia de `index.html`, porque vite-react-ssg hidrata toda página prerenderizada, e hidratar la home sobre otra ruta falla (React no corrige las clases de styled-components que no coinciden). Con el shell vacío, el cliente renderiza de cero.
- **`.env.production`** (commiteado, no tiene secretos): deja `VITE_SPOTIFY_REDIRECT_URI` vacía. `npm run build` también carga `.env.local`, y sin esto el build de producción usaría la Redirect URI de `127.0.0.1`. Vacía, la app usa `${origin}/callback`, así que el mismo build funciona en `<proyecto>.web.app`, en `<proyecto>.firebaseapp.com` y en un dominio propio.

El proyecto de Firebase es **`albumshelf-app`**, y el sitio vive en https://albumshelf-app.web.app (también en `albumshelf-app.firebaseapp.com`). Las dos Redirect URI (`https://albumshelf-app.web.app/callback` y la de `firebaseapp.com`) tienen que estar en el Dashboard de Spotify, junto a la de `127.0.0.1`.

Para publicar:

1. Apagá `npm run dev` si está corriendo: el build lo rompe (ver [Scripts](#scripts)).
2. Corré `npm run deploy` (hace el build y `firebase deploy --only hosting`). El proyecto sale del alias `default` de `.firebaserc`, así que funciona también en un clon nuevo.
3. En el iPhone, cerrá la app anclada desde el selector de apps y volvé a abrirla para tomar la versión nueva. El HTML va con `no-cache`, así que no hace falta nada más.

Para un fork en otro proyecto: creá el proyecto en la [consola de Firebase](https://console.firebase.google.com/), instalá la CLI (`npm install -g firebase-tools`), hacé `firebase login` y `firebase use --add` (crea `.firebaserc`, que se commitea), y agregá las Redirect URI de tus dominios en Spotify.

El Client ID del deploy sale de `VITE_SPOTIFY_CLIENT_ID` en `.env.local` al buildear, y no es secreto: con PKCE no hay client secret. Si algún día el build corre en CI, sin `.env.local`, hay que definirlo ahí. Sin él, la única forma de entrar es con una app propia (ver abajo).

### Spotify: quién puede entrar

Spotify no revisa ni aprueba la app para publicar el sitio. Lo que limita es la cuota de la app (datos de noviembre de 2026):

- **Development Mode** (donde está toda app nueva): hasta **5 usuarios**, cada uno cargado a mano con su email en **User Management**. El resto puede iniciar sesión, pero la API le responde 403. El dueño de la app tiene que tener **Premium**, y si lo pierde la app deja de funcionar.
- **Extended Quota Mode** (usuarios ilimitados): desde mayo de 2025 solo se aceptan pedidos de **organizaciones**, con empresa registrada, un servicio ya lanzado y al menos **250.000 usuarios activos por mes**. Para un proyecto personal no está disponible.

En resumen: con el Client ID del deploy solo pueden entrar hasta 5 personas que agregues vos. El resto puede usar su propia app (ver abajo).

### Cualquiera con Premium: su propia app

El botón verde del header, **Log in with Spotify**, lleva a `/connect`, o directo al login de Spotify si ya hay un Client ID propio guardado. No hay un botón para la app del deploy: ese login solo sirve para las cuentas invitadas, así que la app no lo ofrece. En `/connect` la persona crea su app en el Dashboard de Spotify, siguiendo los pasos de la pantalla, y pega el Client ID. albumshelf inicia sesión a través de esa app, que tiene su propio cupo de 5 usuarios, así que no depende del tuyo. El dueño de esa app tiene que tener Premium.

- El Client ID se guarda en `localStorage` (`albumwall:spotify_client_id`), y solo después de un login que funcionó, para que un ID mal tipeado no quede guardado. El refresh del token usa el mismo ID.
- En el menú de la cuenta se ve qué app está activa, junto con **Forget my Client ID**, que borra el ID, la sesión y la caché.
- `/connect` muestra cuatro pasos y un bloque "Why this is safe" (el login es en la página de Spotify, el Client ID no es una contraseña, nunca pegar el Client secret, cómo revocar el acceso, permisos y política de privacidad). El dueño de la app no necesita agregarse en User Management.
- Si después del login Spotify responde 403, la pantalla explica qué falta: entrar con la misma cuenta que creó la app (o agregar la otra cuenta en User Management), o que el dueño de la app tenga Premium. Lo mismo con un Client ID que Spotify no reconoce.

## Créditos y aviso legal

- Los créditos ("Made by Ronald Web", con link a ronaldweb.com) y el link al repo salen de `src/config/site.ts`. `GITHUB_URL` está vacío hasta que el repo sea público, y el link aparece solo cuando tiene valor.
- `SiteCredits` muestra los avisos que piden las Developer Terms y las Design Guidelines de Spotify: que los datos y las portadas vienen de Spotify, que albumshelf no está afiliado ni avalado por Spotify, que Spotify es marca de Spotify AB y que las portadas son de sus titulares. Aparece en la home (una línea), en el diálogo About, al final de `/connect` y en `/privacy`. Cada álbum mantiene su **Open in Spotify**.
- **Privacidad** (`/privacy`): la política que piden las Developer Terms. Cubre qué permisos pide la app y para qué, qué se guarda en el navegador (con los nombres de las claves), los servicios externos (Spotify y Firebase Hosting), cómo borrar todo y el contacto. Hay que actualizarla si cambian las claves de almacenamiento, los scopes o los servicios externos. Los permisos salen de `src/lib/spotify/permissions.ts`, la misma lista que muestra `/connect`.

## Próximos pasos

Para que cualquiera pueda usarlo, el plan de [docs/ROADMAP.md](docs/ROADMAP.md) tiene dos piezas:

1. **Cliente para devs** (hecho): cada uno pega el Client ID de su propia app de Spotify (ver [Publicar](#cualquiera-con-premium-su-propia-app)).
2. **Home con demo** (hecho): la home explica el proyecto y muestra la interfaz funcionando con una biblioteca empaquetada de 50 discos de 2025, sin login. Para escuchar, Open in Spotify.

Esta primera versión queda así. Lo que podría seguir, si se retoma:

- **El repo de GitHub**: el proyecto todavía no es un repo git. Cuando sea público, cargar `GITHUB_URL` en `src/config/site.ts`, y aparece el link al código en los créditos y en el bloque "Why this is safe" de `/connect`.
- **El header en `/albums` con el celular de costado y sin sesión**: con los filtros visibles no entra en ~750px, y el botón "Log in with Spotify" queda cortado.
- **Singles guardados como canción**: mostrarlos junto a los álbumes (ver [Limitaciones](#limitaciones-conocidas)).
- **Prerender de la home con la demo**, para que las portadas lleguen en el HTML (ver [docs/ROADMAP.md](docs/ROADMAP.md#pendiente)).
- **Una página 404**: hoy una ruta desconocida muestra el layout vacío.

## Licencia

[MIT](LICENSE). El código se puede usar, modificar y redistribuir manteniendo el aviso de copyright. Los datos y las portadas que muestra la app son de Spotify y de sus titulares, no del proyecto (ver [Créditos y aviso legal](#créditos-y-aviso-legal)).

## Estructura

```
docs/ROADMAP.md       cómo se abrió la app a cualquiera: cliente para devs y home con demo
firebase.json         Firebase Hosting: cleanUrls, caché y rewrite a spa.html
scripts/
  build-demo-library.mjs  genera la demo (npm run demo:build) a partir de demo-albums.txt
  spa-fallback.mjs        genera dist/spa.html al final del build
src/
  main.tsx            rutas (vite-react-ssg)
  App.tsx             providers y layout: header, área de la ruta, reproductor
  pages/              Home (intro + demo), AlbumView (coverflow), AlbumDetail, NowPlaying,
                      Connect (Client ID propio), Callback, Privacy
  components/         AlbumGrid, LibraryCoverflow, Album, AlbumDetails, Header, Player,
                      LoginCta, OpenInSpotifyLink, SiteCredits, Logo, BackButton, ...
  context/            Auth, Player, AlbumTransition (Flip entre rutas), CoverflowOpener (dado → coverflow), HeaderBack
  hooks/              useLibrary (Spotify o demo), dado, animaciones del coverflow, Flip,
                      virtualización, drag-scroll, chrome que se esconde al scrollear
  config/site.ts      créditos del desarrollador y link al repo
  lib/spotify/        auth PKCE, Client ID (propio o del deploy), permisos, tokens,
                      cliente de la Web API, tipos, SDK de reproducción
  lib/demo/           sirve la biblioteca empaquetada con las formas de la Web API
  lib/                timeline (orden por fecha de guardado), formato, persistencia de la caché
  data/               demo-library.json (generado con npm run demo:build)
  styles/             tema y estilos globales
```
