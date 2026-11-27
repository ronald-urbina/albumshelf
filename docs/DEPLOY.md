# Publicar

albumshelf es un sitio estático publicado en **Firebase Hosting**, en el proyecto `albumshelf-app`: https://albumshelf-app.web.app (también `albumshelf-app.firebaseapp.com`).

## Publicar una versión

1. **Apagá `npm run dev`** si está corriendo: el build lo rompe.
2. Corré:
   ```sh
   npm run deploy
   ```
   Hace el build y `firebase deploy --only hosting`. El proyecto sale del alias `default` de `.firebaserc`.
3. Verificá que el sitio sirva el build nuevo: el `app-*.js` que carga https://albumshelf-app.web.app tiene que ser el mismo que el de `dist/assets/`.
4. **En el iPhone**, cerrá la app anclada desde el selector de apps y volvé a abrirla. El HTML va con `no-cache`, así que no hace falta nada más.

Requiere la CLI de Firebase (`npm install -g firebase-tools`) y estar logueado (`firebase login`) con una cuenta que tenga acceso al proyecto.

## Cómo está configurado

- **`firebase.json`**: sirve `dist/` con `cleanUrls` (`/connect` → `connect.html`). Cachea `assets/` por un año, porque los nombres llevan hash, y todo lo demás va con `no-cache`. La regla de `no-cache` es `**` y no `*.html`, porque con `cleanUrls` las URLs (`/`, `/albums`) no terminan en `.html`. Si el HTML quedara en caché, después de un deploy pediría assets que Firebase ya borró y la página se rompería.
- **Rutas sin prerender**: todo lo que no existe como archivo (`/albums/:albumId` y cualquier ruta desconocida) se reescribe a `/spa.html`. Ese archivo lo genera `scripts/spa-fallback.mjs` al final del build: es `index.html` con el prerender vaciado. No sirve una copia de `index.html`, porque vite-react-ssg hidrata toda página prerenderizada, e hidratar la home sobre otra ruta falla.
- **CSS en el HTML**: cada página prerenderizada lleva su CSS de styled-components (ver `src/lib/ssrStyles.ts`), así la primera carga se ve con estilos desde el principio.
- **`.env.production`** (commiteado, no tiene secretos): deja `VITE_SPOTIFY_REDIRECT_URI` vacía. `npm run build` también carga `.env.local`, y sin esto el build de producción usaría la Redirect URI de `127.0.0.1`. Vacía, la app usa `${origin}/callback`, así que el mismo build funciona en cualquier dominio del proyecto.
- **Client ID del deploy**: sale de `VITE_SPOTIFY_CLIENT_ID` en `.env.local` al buildear. No es secreto: con PKCE no hay client secret. Si algún día el build corre en CI, hay que definirlo ahí. Sin él, la única forma de entrar es con una app propia.
- **Redirect URIs en Spotify**: el Dashboard de la app del deploy tiene que tener `https://albumshelf-app.web.app/callback`, `https://albumshelf-app.firebaseapp.com/callback` y `http://127.0.0.1:5173/callback`.

## Publicar un fork en otro proyecto

1. Creá un proyecto en la [consola de Firebase](https://console.firebase.google.com/).
2. `firebase login` y `firebase use --add` (elegí el proyecto y poné `default` como alias). Esto reescribe `.firebaserc`.
3. Agregá `https://<proyecto>.web.app/callback` y `https://<proyecto>.firebaseapp.com/callback` como Redirect URIs de tu app en Spotify.
4. Cambiá `GITHUB_URL` y los créditos en `src/config/site.ts`, y el hosting y el contacto en `/privacy` si corresponde.
5. `npm run deploy`.

## Spotify: quién puede entrar

Spotify no revisa ni aprueba la app para publicar el sitio. Lo que limita es la cuota de la app (datos de noviembre de 2026):

- **Development Mode** (donde está toda app nueva): hasta **5 usuarios**. El dueño de la app entra sin más, y el resto tiene que estar cargado a mano con su email en **User Management**. Quien no está puede iniciar sesión, pero la API le responde 403. El dueño tiene que tener **Premium**, y si lo pierde la app deja de funcionar.
- **Extended Quota Mode** (usuarios ilimitados): desde mayo de 2025 solo se aceptan pedidos de **organizaciones**, con empresa registrada, un servicio ya lanzado y al menos **250.000 usuarios activos por mes**. Para un proyecto personal no está disponible.

Por eso cada persona usa **su propia app de Spotify**.

## Cada usuario con su propia app (`/connect`)

- El botón verde **Log in with Spotify** lleva a `/connect`, o directo al login si ya hay un Client ID propio guardado. No hay un botón para la app del deploy: solo serviría para las cuentas invitadas.
- `/connect` muestra cuatro pasos (crear la app, la Redirect URI con botón de copiar, marcar Web API y Web Playback SDK, pegar el Client ID) y un bloque **"Why this is safe"** que explica por qué pegar un Client ID no es entregar la cuenta.
- El Client ID se guarda en el navegador (`albumwall:spotify_client_id`) recién después de un login que funcionó, así un ID mal tipeado nunca queda guardado.
- En el menú de la cuenta se ve qué app está activa, y **Forget my Client ID** borra el ID, la sesión y la caché.

El detalle del diseño y sus decisiones está en [ROADMAP.md](ROADMAP.md).

## Problemas comunes

| Síntoma | Causa y solución |
| --- | --- |
| `firebase deploy` dice `Invalid project id: staging ` | La CLI recuerda en su configuración global (`~/.config/configstore/firebase-tools.json`, clave `activeProjects`) un alias viejo para esta carpeta. Borrá esa entrada y corré `firebase use default` |
| Spotify muestra `INVALID_CLIENT: Invalid redirect URI` | La Redirect URI del Dashboard no coincide exacto con la del sitio (`https://…/callback`) |
| 403 después de iniciar sesión | Entraste con otra cuenta de Spotify distinta de la dueña de la app (agregala en User Management), o el dueño de la app no tiene Premium |
| `/albums/:id` da 404 al recargar | Falta `dist/spa.html` o el rewrite de `firebase.json`. Siempre publicá con `npm run deploy`, que lo genera |
| El iPhone muestra la versión vieja | Cerrá la app anclada desde el selector de apps y volvé a abrirla |
| El build rompe el dev server | No corras `npm run build` ni `deploy` con `npm run dev` levantado |
