import { DottedGlobe } from 'dotted-world-map/globe';

const london = { lat: 51.51, lng: -0.13 };
const cities = [
  { lat: 40.71, lng: -74.01 }, // New York
  { lat: -23.55, lng: -46.63 }, // São Paulo
  { lat: 6.52, lng: 3.38 }, // Lagos
];
const orange = { color: '#e8590c' };

const globe = new DottedGlobe({ height: 60 });
globe.addPin({ ...london, svgOptions: orange });
for (const city of cities) {
  globe.addPin({ ...city, svgOptions: orange });
  globe.addArc({ from: london, to: city, svgOptions: orange });
}

const svg = globe.getSVG({
  center: { lat: 25, lng: -30 },
  outline: true,
  title: 'Routes from London on a dotted globe',
});
