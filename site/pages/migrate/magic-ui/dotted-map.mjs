import { createMap } from 'svg-dotted-map';

// The component's two calls, with its default props and one marker.
const { points, addMarkers } = createMap({
  width: 150,
  height: 75,
  mapSamples: 5000,
});
const markers = addMarkers([{ lat: 51.5074, lng: -0.1278, size: 0.8 }]);

// Its drawing: a circle for each point and each marker, and with `stagger`
// every other row is moved right by half a step.
const rows = [...new Set(points.map((point) => point.y))];
const step = Math.min(
  ...points
    .slice(1)
    .map((point, i) => point.x - points[i].x)
    .filter((gap) => gap > 0),
);
const circle = ({ x, y }, r, fill) =>
  `<circle cx="${x + (rows.indexOf(y) % 2 === 1 ? step / 2 : 0)}" cy="${y}" r="${r}" fill="${fill}" />`;
const svg = `<svg viewBox="0 0 150 75" role="img" aria-label="World map">${[
  ...points.map((point) => circle(point, 0.2, 'currentColor')),
  ...markers.map((marker) => circle(marker, marker.size ?? 0.2, '#FF6900')),
].join('')}</svg>`;
