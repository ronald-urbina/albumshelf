# Cómo funciona

El detalle de cada parte de albumshelf, sus limitaciones y los avisos legales. Para correrlo o publicarlo, ver [DEVELOPMENT.md](DEVELOPMENT.md) y [DEPLOY.md](DEPLOY.md).

## Home con demo (`/`)

- Una pantalla, sin scroll. Arriba, una franja con qué es albumshelf, el botón verde **Log in with Spotify** y el aviso de que hace falta Spotify Premium. Abajo, el coverflow real con una biblioteca de demo de 50 discos de 2025.
- **Sin sesión se puede usar toda la app sobre la demo:** el coverflow, el dado, los filtros y la página de cada álbum con su animación. No se puede reproducir (aparece **Open in Spotify**) ni guardar temas (los botones de guardar no aparecen, porque sin biblioteca estarían todos vacíos).
- Con sesión, `/` lleva directo a `/albums`.
- **En el celular**, al primer scroll la intro se colapsa y el botón de login pasa al header. Al recargar vuelve a aparecer. De costado, la intro va a la izquierda del primer disco, y el header y el footer se esconden mientras scrolleás el coverflow y vuelven al frenar. Los créditos pasan al final de la lista, y el botón de info repite el texto de la intro.

## Coverflow (`/albums`)

- Carrusel horizontal (vertical en el celular) con la portada enfocada al centro. Las demás se inclinan en 3D, con un brillo difuminado detrás.
- En desktop se recorre arrastrando con el mouse o con la rueda, y al frenar se acomoda en el disco más cercano.
- **Orden:** del álbum guardado más reciente al más viejo.
- **Filtro:** Todos / Álbumes / Singles y EPs, guardado en la URL (`?type=`).
- **Vuelve donde lo dejaste:** al volver al coverflow (con el botón de la app, el atrás del navegador, el gesto de iOS o desde el logo) queda centrado el último disco que mirabas. Se recuerda por id del álbum, no por posición del scroll, así no falla si cambia el tamaño o la orientación. Sobrevive a una recarga en el medio y se borra al cerrar la pestaña.
- **Álbumes nuevos:** al volver a la app se pide un solo álbum a Spotify para ver si algo cambió. Si guardaste un disco, aparece primero en uno o dos segundos, y si estabas mirando otro, el carrusel no salta.
- Carga las páginas a medida que te acercás al final, solo monta las portadas visibles y guarda la lista en el navegador para mostrarla al instante al recargar.

## Página del álbum (`/albums/:albumId`)

- La portada vuela desde el carrusel y vuelve al salir.
- Arriba del título, el tipo de lanzamiento: Album, Single, EP o Compilation. La Web API de Spotify no tiene un tipo EP (los devuelve como `single`), así que la app aplica la regla de Spotify for Artists: es EP si tiene 4 a 6 temas, o 1 a 3 cuando alguno dura 10 minutos o más.
- El avatar del artista, todos los temas (agrupados por disco cuando hay más de uno), la duración, la fecha y los créditos © y ℗. Con sesión, cada tema muestra si lo guardaste y se puede guardar o quitar.
- **Play del álbum** (botón redondo, como el de Spotify) con **Open in Spotify** al lado. Arranca desde el primer tema y, si el álbum ya suena, pasa a ser pausa. Si no hay forma de reproducir, queda solo **Open in Spotify**, destacado, con un aviso que explica por qué.
- **Open in Spotify** abre la app de Spotify si está instalada, y si no la web. En la compu primero prueba la app y, si en ~1,2 s no responde, abre la web en otra pestaña.
- **Con el celular de costado**, la portada queda fija a la izquierda mientras scrolleás los temas.

## Álbum al azar

El dado del header abre un álbum elegido al azar entre **todos** los guardados, no solo los que el coverflow ya cargó. Prefiere álbumes completos antes que singles o EPs, y no repite el que estás viendo. Si el elegido ya está en el carrusel, primero se desliza hasta él y después lo abre.

## Reproductor

Una barra flotante abajo y una pantalla completa (`/now-playing`). Reproduce de tres formas:

- **En el navegador** (Web Playback SDK), con temas completos. Requiere Premium y una computadora: no funciona en navegadores de celular.
- **En otro dispositivo** (Spotify Connect): muestra y controla lo que suena en el celular, la app de escritorio o un parlante, con la opción de pasarlo a este navegador.
- **En el celular**, el play manda el álbum a la app de Spotify abierta en el teléfono, aunque no esté sonando nada. Si hay varios dispositivos disponibles, pregunta en cuál. Requiere Premium.

Hay un tercer modo, de previews de 30 segundos, pero Spotify ya casi no las da a las apps nuevas.

**Con el celular de costado**, la barra pasa a ser un mini reproductor en la esquina inferior derecha (portada, tema y artista, play/pausa), que flota sobre el coverflow sin quitarle alto.

## Instalar como app

albumshelf se puede agregar a la pantalla de inicio y abre a pantalla completa, sin la barra del navegador:

- **iPhone (Safari):** Compartir → **Agregar a inicio**.
- **Android (Chrome):** menú ⋮ → **Instalar app**.

Para tomar una versión nueva en el iPhone, cerrá la app desde el selector de apps y volvé a abrirla.

## Limitaciones conocidas

- **Solo álbumes guardados.** La app lee tus álbumes guardados (`/me/albums`). En Spotify, guardar un lanzamiento (el "+" de la página del álbum o del single) y darle like a una canción (el "+" o el corazón del tema) son **dos bibliotecas independientes**: guardar un álbum no le da like a sus temas, y darle like a todos los temas no guarda el álbum. Un single al que solo le diste like al tema queda en "Canciones que te gustan" y no aparece en albumshelf, ni en el filtro Singles y EPs. Para verlo, guardalo desde la página del lanzamiento.
- **Premium.** Reproducir y controlar dispositivos requiere Premium. Spotify ya no le dice a la app si la cuenta es Premium, así que la app lo descubre al intentar reproducir.
- **Previews.** Spotify devuelve las previews vacías en casi todos los temas para las apps nuevas. Una cuenta gratuita no puede reproducir nada en la app y le queda **Open in Spotify**.
- **Reproducir en el celular.** Necesita la app de Spotify abierta en el teléfono. Si queda un rato en segundo plano, iOS la suspende y deja de aparecer; al volver a abrirla reaparece en unos segundos.
- **Usuarios por app.** Spotify limita cada app en Development Mode a 5 usuarios, por eso cada persona usa su propia app (ver [DEPLOY.md](DEPLOY.md#spotify-quién-puede-entrar)).
- **Aviso de seguridad en React Router.** `npm audit` marca una redirección abierta en React Router 6. El arreglo está en la versión 7, que `vite-react-ssg` todavía no soporta. En esta app no se puede explotar, porque solo navega a rutas propias armadas con ids de Spotify y nunca a una URL que venga de afuera.

## Créditos, privacidad y avisos de Spotify

- Los créditos ("Made by Ronald Web") y el link al [repo](https://github.com/ronald-urbina/albumshelf) salen de `src/config/site.ts`.
- `SiteCredits` muestra los avisos que piden las Developer Terms y las Design Guidelines de Spotify: los datos y las portadas vienen de Spotify, albumshelf no está afiliado ni avalado por Spotify, Spotify es marca de Spotify AB y las portadas son de sus titulares. Aparece en la home, en el diálogo de info, en `/connect` y en `/privacy`. Cada álbum mantiene su **Open in Spotify**.
- **Privacidad** (`/privacy`): qué permisos pide la app y para qué, qué se guarda en el navegador (con los nombres de las claves), los servicios externos (Spotify y Firebase Hosting), cómo borrar todo y el contacto. Hay que actualizarla si cambian las claves de almacenamiento, los permisos o los servicios externos.
