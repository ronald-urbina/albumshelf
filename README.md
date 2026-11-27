# albumshelf

**Meet your collection again.** Your saved Spotify albums on a shelf you can flip through, cover by cover.

**[Try the demo →](https://albumshelf-app.web.app)** · First version: an experiment, not a product.

![albumshelf: the home page with the demo, a coverflow of album covers in 3D](docs/images/albumshelf-home.png)

## What it is

A UI and Spotify Web API experiment. The idea is to show an album collection in a more playful way than a list, so it nudges you to listen to **whole albums** instead of single tracks. That's why the cover is at the center of everything.

It isn't a full Spotify client: there's no search, no playlists, no recommendations, and no backend.

## What it does

- **Coverflow** of your saved albums, newest first, filtered by Albums or Singles and EPs.
- **The cover flies** from the carousel to the album page and back (GSAP Flip).
- **Album page** with its tracks, play for the whole record, and **Open in Spotify**.
- **A die** that opens a random album from your entire library.
- **Player**: on a computer it plays in the browser; on a phone it sends the album to the Spotify app and controls it from here.
- **Works on desktop and on phones held upright or sideways**, and installs as an app (PWA).

## How to use it

- **Without an account:** the [demo](https://albumshelf-app.web.app) shows the whole interface with 50 albums from 2025.
- **With your library:** you need **Spotify Premium** and your own Spotify app. It's free and takes two minutes: tap **Log in with Spotify** and follow the steps on screen. Spotify caps each app at 5 users, so everyone uses their own.

## Development

```sh
cp .env.example .env.local   # fill in VITE_SPOTIFY_CLIENT_ID
npm install
npm run dev                  # http://127.0.0.1:5173 (not localhost)
```

Needs Node 20.19+ or 22.12+ and a Spotify app with the Redirect URI `http://127.0.0.1:5173/callback`.

**Stack:** React 19, TypeScript, Vite 8 with [vite-react-ssg](https://github.com/Daydreamer-riri/vite-react-ssg) (prerendering), React Router, styled-components, TanStack Query and Virtual, GSAP. No backend: login is PKCE in the browser.

## Documentation

The detailed docs are in Spanish.

| | |
| --- | --- |
| [FEATURES.md](docs/FEATURES.md) | How each part works, known limitations, privacy and Spotify notices |
| [DEVELOPMENT.md](docs/DEVELOPMENT.md) | Setup, scopes, scripts, the demo library, caching, testing on a phone |
| [DEPLOY.md](docs/DEPLOY.md) | Publishing on Firebase Hosting, Spotify's limits, each user's own app, troubleshooting |
| [ROADMAP.md](docs/ROADMAP.md) | How the app was opened to anyone, and what could come next |

## License

[MIT](LICENSE). The data and artwork the app shows belong to Spotify and their rights holders. albumshelf isn't affiliated with or endorsed by Spotify.
