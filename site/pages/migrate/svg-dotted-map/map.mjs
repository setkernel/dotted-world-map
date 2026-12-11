import { createMap } from 'svg-dotted-map';

const { points, addMarkers } = createMap({
  width: 150,
  height: 75,
  mapSamples: 4500,
});

const markers = addMarkers([
  { lat: 40.7128, lng: -74.006, size: 1 }, // New York
  { lat: 51.5074, lng: -0.1278 }, // London
  { lat: -33.8688, lng: 151.2093 }, // Sydney
]);

const circle = ({ x, y }, r, fill) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" />`;
const svg = `<svg viewBox="0 0 150 75" role="img" aria-label="World map">${[
  ...points.map((point) => circle(point, 0.25, 'currentColor')),
  ...markers.map((marker) => circle(marker, marker.size ?? 0.6, '#e8590c')),
].join('')}</svg>`;
