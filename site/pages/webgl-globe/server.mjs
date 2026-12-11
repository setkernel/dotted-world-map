import { getGlobeSVG } from 'dotted-world-map/webgl';

const svg = getGlobeSVG({
  width: 400,
  height: 400,
  phi: 4.4,
  theta: 0.3,
  dark: 1,
  diffuse: 1.2,
  mapSamples: 12000,
  mapBrightness: 6,
  baseColor: [0.3, 0.3, 0.3],
  glowColor: [0.6, 0.6, 0.6],
  markerColor: [1, 0.48, 0.24],
  markers: [
    { location: [51.51, -0.13], size: 0.05 },
    { location: [19.08, 72.88], size: 0.05 },
  ],
  arcs: [{ from: [51.51, -0.13], to: [19.08, 72.88], color: [1, 0.48, 0.24] }],
});
