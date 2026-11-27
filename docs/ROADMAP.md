# Roadmap: abrir albumshelf a cualquiera

Spotify limita las apps en Development Mode a 5 usuarios, cargados a mano, y exige que el dueño de la app tenga Premium. La cuota extendida solo está abierta a organizaciones con 250.000 usuarios activos por mes, así que no es una opción. Ver [DEPLOY.md](DEPLOY.md#spotify-quién-puede-entrar).

Para que cualquiera pueda usar albumshelf hay dos piezas que se complementan:

| Quién | Qué usa | Necesita |
| --- | --- | --- |
| Cualquiera (curiosos, portfolio) | **Home con demo**: toda la app con una biblioteca de 50 discos de 2025, sin login | Nada |
| Devs y cualquiera con Premium | **Cliente para devs**: su propio Client ID, con su biblioteca real | Cuenta de Spotify Premium y 2 minutos en el Dashboard |
| El dueño y hasta 4 personas más | El Client ID del deploy (`VITE_SPOTIFY_CLIENT_ID`) | Estar en User Management. La UI no ofrece este login: queda como respaldo de `getClientId()` |

Estado (noviembre de 2026): **las dos piezas están implementadas**, y la lista de la demo es definitiva. Lo que queda está al final de cada sección.

---

## 1. Cliente para devs: cada uno trae su Client ID

**Implementado.**

### Idea

Con PKCE no hay client secret, así que el Client ID no es secreto y la app puede pedírselo al usuario. Cada dev crea su propia app en el Dashboard de Spotify, pega el Client ID en albumshelf, y el login y la renovación del token usan ese ID. El dev es dueño de su app y queda dentro de su propio cupo. Spotify permite hasta 25 Client IDs por cuenta, así que crear una más no le cuesta nada.

Proyectos open source como spotify-tui, ncspot o Spotifort ya funcionan así.

### Flujo

1. **La única entrada es `LoginCta`**, el botón verde **Log in with Spotify**. Está en la intro de la home (junto a "Needs Spotify Premium"), en el diálogo de info y en el header. En la home, el header lo muestra recién cuando la intro se colapsa.
   - Sin un Client ID propio guardado, lleva a `/connect`.
   - Con uno guardado, inicia el login directo con ese ID.
   - No hay botón para la app del deploy: para casi todos terminaría en un 403.
2. **`/connect`** ("Use your own Spotify app") avisa que **hace falta Premium** y muestra cuatro pasos numerados (círculos grandes unidos por una línea):
   1. Crear una app en el [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) (link subrayado, en otra pestaña). Cualquier nombre sirve.
   2. Agregar la **Redirect URI** que muestra la pantalla, con botón de copiar. Es `VITE_SPOTIFY_REDIRECT_URI` o, si está vacía (producción), `${origin}/callback`. Tiene que coincidir exacto.
   3. Marcar **Web API** y **Web Playback SDK**.
   4. Pegar el **Client ID** (está en "Basic Information") y tocar **Log in with my app**. El formulario vive dentro de este paso.
   - No hay paso de **User Management**: se probó con una cuenta real (noviembre de 2026) y el dueño de la app entra sin agregarse. Solo hace falta para que otra cuenta use esa misma app.
   - Debajo hay un bloque **"Why this is safe"**, siempre visible, para que pegar un ID no parezca entregar la cuenta: el login es en accounts.spotify.com y albumshelf nunca ve la contraseña, un Client ID no es una contraseña, nunca hay que pegar el Client secret, no hay servidor, y cómo revocar el acceso (spotify.com/account/apps o Forget my Client ID). Sigue la lista de permisos de `permissions.ts` (la misma de `/privacy`) y links a la política de privacidad y, cuando `GITHUB_URL` tenga valor, al código.
   - Si ya hay un ID propio, la pantalla lo muestra abreviado ("Using your app 3f2a…9c1d") con **Forget my Client ID**.
   - El back del header vuelve a la página anterior, o a la home si se entró directo.
3. **Validación**: el campo acepta 32 caracteres hexadecimales (sin importar mayúsculas ni espacios alrededor). Si no, muestra el error sin salir de la página.
4. **Login**: el ID **no se guarda todavía**. Viaja en `sessionStorage` (`albumwall:pending_client_id`) junto al code verifier de PKCE. Recién cuando el intercambio del código funciona, se guarda en `localStorage` (`albumwall:spotify_client_id`), así un ID mal tipeado nunca queda guardado. Si el ID cambió respecto del anterior, se borra la caché de TanStack Query, porque puede ser otra cuenta. El refresh del token usa siempre `getClientId()`, que es el mismo ID con el que se emitió.
5. **Errores en `/callback`** (`describeFailure` en `CallbackPage.tsx`):
   - `SpotifyAuthError` (de `auth.ts`), por ejemplo un Client ID que Spotify no reconoce: un mensaje con qué revisar.
   - `SpotifyApiError` con 403 en `/me` justo después del login: casi siempre es que se entró con otra cuenta de Spotify distinta de la que creó la app (hay que agregarla en User Management), o que el dueño de la app no tiene Premium.
   - Una Redirect URI mal configurada la ataja Spotify en su propia página (`INVALID_CLIENT: Invalid redirect URI`), y la app no se entera. Por eso la pantalla insiste en copiarla exacta.
   - Debajo del mensaje siempre está **Back to start**, y cuando sirve (`suggestConnect`), también **Use your own Spotify app**.
6. **Salir**: **Forget my Client ID** está en `/connect` y en el menú de la cuenta, donde también se ve qué app está activa. Borra el ID, la sesión y la caché, incluida la de IndexedDB, y vuelve a la home. **Log out** cierra la sesión pero conserva el ID, así el próximo login va directo.

Código: `lib/spotify/clientId.ts` (`getClientId`, validación), `lib/spotify/permissions.ts`, `pages/ConnectPage.tsx`, `components/LoginCta`, `SpotifyAuthError` en `auth.ts`, `SpotifyApiError` en `client.ts` y `describeFailure` en `CallbackPage.tsx`.

### Riesgos y pendientes

- **Política de Spotify**: no hay una respuesta oficial sobre si una app pública puede pedirle a cada usuario que registre su propia app. Tampoco encontré una regla que lo prohíba, y es práctica común en proyectos open source. Si el proyecto crece, conviene preguntar en el foro de developers.
- **Resuelto** (noviembre de 2026): el dueño de la app no necesita agregarse en User Management, así que `/connect` ya no lo pide.

---

## 2. Home con demo: toda la app con una biblioteca empaquetada, sin login

**Implementado** (noviembre de 2026). La lista es definitiva: 50 discos de 2025, ordenados del #1 al #50 según una lista de los mejores del año, con 705 temas y 50 artistas, y pesa 49 KB gzip. En la app no se presenta como el ranking de ninguna publicación.

### Cómo quedó

- **Toda la app funciona sin sesión.** No hay rutas `/demo`. Sin sesión, `/albums` y `/albums/:id` muestran la demo, con el coverflow, el filtro, el dado y el Flip.
  - Reproducir no se puede: la página del álbum cae en el mismo caso que "sin Premium", con **Open in Spotify** como acción principal y un aviso con link a `/connect`.
  - Los botones de guardar tema no aparecen: sin biblioteca, todos estarían vacíos. La invitación a conectar Spotify queda en el aviso de reproducción.
  - El header muestra el dado y **Connect Spotify** en lugar del avatar.
- **Home (`/`)**: una sola pantalla, sin scroll de página, porque en mobile el coverflow se scrollea en vertical y un scroll de página lo pisaría.
  - El coverflow ocupa toda la pantalla. La intro (título, frase y "Needs Spotify Premium") va encima, translúcida, como una extensión del header.
  - La altura de la intro se publica como `--header-height` para el coverflow, así `AlbumGrid` la trata igual que al header en `/albums` y el brillo de las portadas corre por debajo.
  - Con sesión, `/` lleva a `/albums`.
- **Datos con TanStack Query, no con `setQueryData`.** `useLibrary()` devuelve las query keys y las `queryFn` según el modo: `spotify`, `demo`, o `pending` en el primer render, mientras se revisa la sesión guardada.
  - Las keys de Spotify son las de siempre, así que la caché persistida sigue siendo válida. Las de la demo llevan el prefijo `demo` y no se persisten.
  - `setQueryData` se descartó por tres motivos: un refetch le pegaría a Spotify sin token, se mezclaría con la caché persistida de `savedAlbums` y obligaría a precargar todo.
- **Sesión guardada**: si hay tokens en `localStorage`, el modo es `spotify` mientras `/me` está en vuelo, así al recargar no aparece la demo por un instante.
- **Formato**: `{ generatedAt, albums: [{ album, tracks }], artists: { [id]: { id, name, images } } }` (`artists` guarda el artista principal de cada álbum, para el avatar), con solo los campos que usa la UI. `lib/demo/demoLibrary.ts` lo sirve con las formas de `/me/albums`, `/albums/{id}` y `/albums/{id}/tracks`. El `added_at` es sintético, un minuto entre álbumes, para respetar el orden de la lista bajo `sortNewestFirst`.
- **Script**: `scripts/build-demo-library.mjs` usa Client Credentials, con `SPOTIFY_CLIENT_SECRET` en `.env.local`, o un `SPOTIFY_ACCESS_TOKEN`.
  - Resuelve `Artista — Álbum` con la búsqueda, o toma la URL del álbum directamente.
  - Compara hasta 10 resultados y prefiere el título exacto. Si no lo hay, elige el original antes que las ediciones deluxe, en vivo o alternativas.
  - Al final lista lo que no encontró y lo que no coincidió exacto, para revisarlo.
- **Portadas**: las URLs de `i.scdn.co` tal como vienen, cada álbum con su **Open in Spotify**, como piden las guías de Spotify.

### Pendiente

- Prerender de la home con la demo: hoy se prerenderiza sin datos, porque el JSON se carga después del montaje. Para tener las portadas en el HTML habría que pasar el JSON al render del SSG y verificar que `AlbumGrid` no toque `window` en el render.
- Top "del momento": descartado por ahora (las playlists editoriales ya no se leen por API).

---

## Después de la v1

Esta primera versión es un experimento y queda así. Lo que podría seguir, si se retoma:

- **El header en `/albums` con el celular de costado y sin sesión**: con los filtros visibles no entra en ~750px, y el botón "Log in with Spotify" queda cortado.
- **Singles guardados como canción**: mostrarlos junto a los álbumes. Implica recorrer también las canciones guardadas (`/me/tracks`, de a 50) y combinar dos listas ordenadas por fecha, por eso quedó afuera (ver [FEATURES.md](FEATURES.md#limitaciones-conocidas)).
- **Prerender de la home con la demo** (ver "Pendiente" en la sección 2).
- **Una página 404**: hoy una ruta desconocida muestra el layout vacío.
- **React Router 7**, cuando vite-react-ssg lo soporte, para cerrar el aviso de `npm audit`.
