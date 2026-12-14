// Loads MapLibre with its worker bundled by Vite. MapLibre looks for its worker next to its
// own file by default, which breaks once Vite bundles it; vector tiles then never decode.
import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';

setWorkerUrl(new URL(workerUrl, location.href).href);

export { maplibreGL } from '@maplibre/maplibre-gl-leaflet';
