import { DottedGlobe } from 'dotted-world-map/globe';

const svg = new DottedGlobe({ height: 60 }).getSVG({
  center: { lat: 20, lng: 80 },
  limb: { size: 0.3, opacity: 0.25 },
  countryColors: { IND: '#c2410c', CHN: '#0969da' },
  title: 'India and China on a dotted globe',
});
