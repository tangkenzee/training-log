# Heatmap

Every GPS route drawn on one map, filterable by sport and year, on satellite by default. The map code downloads only when this page opens.

## Sub-features

- `routes` draws every route and counts them (`#m-count`).
- `basemap` switches between satellite, dark, light and streets (`#m-base`). Satellite is the default.
- `lazy` loads Leaflet and MapLibre only on this route.

## How to get to it (user POV)

- The Heatmap tab (`#nav a[data-route=map]`), or `#/map`.

## Driving it with verify.mjs

Preconditions: demo data, desktop viewport. Tiles are faked with a 1×1 image.

- **Open.** Click the Heatmap tab. `.leaflet-container` appears and `#m-count` reads "N activities".
- **Default.** `#m-base` is `satellite`.
- **Proof.** `heatmap--heatmap.png`. Fake tiles render as flat colour. Check that the routes and the panel are visible.

## Gotchas

- Real tiles come from Esri, OpenStreetMap and OpenFreeMap. The Content Security Policy must allow them, and only a real browser on the live site proves they load.
- On phones the panel starts collapsed, so switch basemaps on desktop.
