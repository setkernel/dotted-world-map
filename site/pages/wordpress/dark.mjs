import { DottedMap } from 'dotted-world-map';

const map = new DottedMap({ height: 40 });
for (const [lat, lng] of [
  [40.7128, -74.006],
  [51.5072, -0.1276],
  [35.6762, 139.6503],
]) {
  map.addPin({ lat, lng, svgOptions: { color: '#e8590c', radius: 0.7 } });
}
const svg = map.getSVG({
  shape: 'hexagon',
  color: '#e9e6df',
  backgroundColor: '#1b1a17',
  title: 'Hexagon world map on a dark background with pinned cities',
});
