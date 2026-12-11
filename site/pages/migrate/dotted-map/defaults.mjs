import { DottedMap } from 'dotted-world-map';

// The defaults of dotted-map 3.x, written out. For its black dots, add
// color: '#000' to getSVG(): without it, the dots take the page's text colour.
const map = new DottedMap({
  height: 60,
  grid: 'vertical',
  region: { lat: { min: -56, max: 71 }, lng: { min: -168, max: 168 } },
});
const svg = map.getSVG({ radius: 0.5 });
