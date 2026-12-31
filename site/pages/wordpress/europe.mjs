import { DottedMap } from 'dotted-world-map';

const map = new DottedMap({
  height: 40,
  countries: [
    'FRA',
    'DEU',
    'ESP',
    'ITA',
    'GBR',
    'PRT',
    'NLD',
    'BEL',
    'CHE',
    'AUT',
  ],
});
for (const [lat, lng] of [
  [48.8566, 2.3522],
  [52.52, 13.405],
  [40.4168, -3.7038],
]) {
  map.addPin({ lat, lng, svgOptions: { color: '#e8590c', radius: 0.7 } });
}
const svg = map.getSVG({
  color: '#8c959f',
  title: 'Ten European countries with pins in Paris, Berlin and Madrid',
});
