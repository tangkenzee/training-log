# Offline and install

The site can be added to a phone's home screen and opens without a connection. Pages come from the network first, so new versions show up straight away.

## Sub-features

- `sw` registers the service worker at `sw.js` with scope `/training-log/`.
- `offline-open` opens the app and its data with no connection.
- `pages` saves each page under its own address, so visiting privacy.html doesn't replace the app.
- `install` shows an Install button on the Help page where the browser offers one.

## How to get to it (user POV)

- Visit once while online. Later, open it with no signal, or from the home screen icon.

## Driving it with verify.mjs

Preconditions: service workers allowed (`{ sw: true }`), phone viewport.

- **Register.** Open the base URL and wait for `navigator.serviceWorker.ready`, then reload.
- **Visit.** Open the demo, `#/review` and `privacy.html`.
- **Offline.** `setOffline(true)`, then open `#/`. The dashboard (`.tiles`) loads.
- **Proof.** `offline--offline.png`.

## Gotchas

- Installing to a home screen can't be automated here. Check it on a real phone after changes to `public/manifest.webmanifest` or the icons.
- Bump `CACHE` in `public/sw.js` when you change what it caches or how.
