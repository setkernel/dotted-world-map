import { createMap } from 'dotted-world-map/svg-dotted-map/countries';

const { points } = createMap({
  width: 100,
  height: 100,
  mapSamples: 3000,
  countries: ['FRA'],
});

const circles = points.map(
  ({ x, y }) => `<circle cx="${x}" cy="${y}" r="0.6" fill="currentColor" />`,
);
const svg = `<svg viewBox="0 0 100 100" role="img" aria-label="Map of France">${circles.join('')}</svg>`;
