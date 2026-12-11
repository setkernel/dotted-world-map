// The playground's globe mode: each change of the globe form updates one
// globe, drawn by the built `dotted-world-map/webgl` entry. The address bar
// keeps the mode and the fields that differ from their defaults, after
// "#mode=globe". Run npm run build && npm run site, then serve _site/.
/* global document, location, history, window, requestAnimationFrame, URLSearchParams, RadioNodeList */
import { createGlobe } from 'dotted-world-map/webgl';

// cobe's README options, and two other starting points.
const PRESETS = {
  readme: {
    diffuse: '1.2',
    mapSamples: '16000',
    mapBrightness: '6',
    baseColor: '#4d4d4d',
    markerColor: '#ff80ff',
    markers: '37.7595, -122.4367, 0.03\n40.7128, -74.006, 0.1',
    arcs: '37.7595, -122.4367, 40.7128, -74.006',
    arcColor: '#ff80ff',
    arcWidth: '0.5',
    arcHeight: '0.3',
    markerElevation: '0.02',
  },
  night: {
    dark: '1',
    diffuse: '1.5',
    mapSamples: '20000',
    mapBrightness: '5',
    baseColor: '#333333',
    glowColor: '#5c6b80',
    markerColor: '#ff7a3d',
    theta: '0.3',
    markers:
      '40.71, -74.01, 0.05\n51.51, -0.13, 0.05\n1.35, 103.82, 0.05\n-33.87, 151.21, 0.05',
    arcs: '40.71, -74.01, 51.51, -0.13\n51.51, -0.13, 1.35, 103.82\n1.35, 103.82, -33.87, 151.21',
    arcColor: '#ff7a3d',
  },
  flat: {
    flatten: '1',
    spin: '',
    mapSamples: '30000',
    mapBrightness: '4',
    baseColor: '#808080',
    markers: '48.86, 2.35, 0.04\n35.68, 139.69, 0.04',
  },
};

const form = document.getElementById('globe-controls');
const canvas = document.getElementById('globe-canvas');
const code = document.getElementById('globe-code');
const status = document.getElementById('globe-status');
const parts = {
  map: document.getElementById('map-play'),
  globe: document.getElementById('globe-play'),
};
const modes = document.querySelectorAll('[data-mode]');

const rgb = (hex) =>
  [1, 3, 5].map((i) => +(parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(2));
const rows = (text) =>
  text
    .split('\n')
    .map((line) => line.split(',').map(Number))
    .filter((numbers) => numbers.length > 1 && numbers.every(Number.isFinite));
const PARSE = {
  markers: (text) =>
    rows(text).map(([lat, lng, size = 0.05]) => ({
      location: [lat, lng],
      size,
    })),
  arcs: (text) =>
    rows(text)
      .filter((numbers) => numbers.length >= 4)
      .map(([a, b, c, d]) => ({ from: [a, b], to: [c, d] })),
};
const valueOf = (el) => {
  if (el.type === 'color') return rgb(el.value);
  if (PARSE[el.name]) return PARSE[el.name](el.value);
  return Number(el.value);
};

// Every option, and those that differ from the library's defaults, which
// are the fields' first values.
const read = () => {
  const all = {};
  const changed = {};
  for (const el of form.querySelectorAll('[name]:not([name="spin"])')) {
    all[el.name] = valueOf(el);
    if (el.value !== el.defaultValue) changed[el.name] = all[el.name];
    const output = form.elements[`${el.name}-value`];
    if (output) output.value = el.value;
  }
  return { all, changed, spin: form.elements.spin.checked };
};

const quote = (text) => `'${text.replace(/[\\']/g, '\\$&')}'`;
const literal = (value, indent = '') => {
  if (typeof value === 'string') return quote(value);
  if (Array.isArray(value) && value.every((v) => typeof v === 'number')) {
    return `[${value.join(', ')}]`;
  }
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    return `[\n${value.map((v) => `${indent}  ${literal(v, `${indent}  `)},\n`).join('')}${indent}]`;
  }
  if (typeof value !== 'object') return String(value);
  const entries = Object.entries(value).map(
    ([key, v]) => `${key}: ${literal(v, `${indent}  `)}`,
  );
  const flat = `{ ${entries.join(', ')} }`;
  if (flat.length + indent.length <= 60 && !flat.includes('\n')) return flat;
  return `{\n${entries.map((e) => `${indent}  ${e},\n`).join('')}${indent}}`;
};

let globe;
let spinning = false;
let phi = 0;
const spin = () => {
  if (!spinning) return;
  phi += 0.005;
  globe.update({ phi });
  requestAnimationFrame(spin);
};

const save = () => {
  const params = new URLSearchParams({ mode: 'globe' });
  for (const el of form.querySelectorAll('[name]')) {
    if (el.type === 'checkbox') {
      if (el.checked !== el.defaultChecked)
        params.set(el.name, el.checked ? 'on' : '');
    } else if (el.value !== el.defaultValue) params.set(el.name, el.value);
  }
  history.replaceState(null, '', `#${params}`);
};

const draw = () => {
  const { all, changed, spin: wanted } = read();
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const options = { width: 600, height: 600, devicePixelRatio: ratio, ...all };
  phi = all.phi;
  if (globe) globe.update(options);
  else globe = createGlobe(canvas, options);
  if (wanted !== spinning) {
    spinning = wanted;
    spin();
  }
  const shown = { width: 600, height: 600, devicePixelRatio: 2, ...changed };
  code.textContent = [
    "import { createGlobe } from 'dotted-world-map/webgl';\n",
    ...(wanted ? [`let phi = ${all.phi};`] : []),
    `const globe = createGlobe(canvas, ${literal(shown).replace(
      /\n}$/,
      wanted
        ? '\n  onRender: (state) => {\n    state.phi = phi += 0.005;\n  },\n}'
        : '\n}',
    )});`,
  ].join('\n');
  status.textContent =
    canvas.style.display === 'none'
      ? 'Drawn as SVG: this browser gave no fast WebGL context.'
      : 'Drawn with WebGL.';
  save();
};

const apply = (params) => {
  form.reset();
  for (const [name, value] of params) {
    const field = form.elements[name];
    if (field instanceof RadioNodeList) field.value = value;
    else if (field?.type === 'checkbox') field.checked = value === 'on';
    else if (field) field.value = value;
  }
  draw();
};

// Shows one mode of the playground. The map's own script keeps its hash.
const show = (mode) => {
  for (const button of modes) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
  parts.map.hidden = mode !== 'map';
  parts.globe.hidden = mode !== 'globe';
  if (mode !== 'globe') {
    spinning = false;
    return;
  }
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get('mode') === 'globe') {
    params.delete('mode');
    apply(params);
  } else {
    apply(new URLSearchParams(PRESETS.readme));
  }
};

for (const button of modes) {
  button.addEventListener('click', () => {
    if (button.dataset.mode === 'map') {
      history.replaceState(null, '', location.pathname + location.search);
    }
    show(button.dataset.mode);
  });
}
for (const button of document.querySelectorAll('[data-globe-preset]')) {
  button.addEventListener('click', () =>
    apply(new URLSearchParams(PRESETS[button.dataset.globePreset])),
  );
}
form.addEventListener('input', draw);
form.addEventListener('reset', () => requestAnimationFrame(draw));
if (location.hash.startsWith('#mode=globe')) show('globe');
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#mode=globe')) show('globe');
});
