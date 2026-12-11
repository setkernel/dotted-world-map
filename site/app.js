// The playground: each change of the form draws the map again with the built
// ESM entry. In globe mode it draws a globe with the globe entry, which it
// loads the first time, and turns it with the entry's `spin`: by dragging,
// and on its own. Run npm run build && npm run site, then serve _site/.
/* global document, navigator, performance, requestAnimationFrame, cancelAnimationFrame,
   location, history, window, setTimeout, clearTimeout, URL, URLSearchParams, Blob, RadioNodeList,
   MutationObserver */
import { DottedMap } from 'dotted-world-map';
import { interactive } from 'dotted-world-map/interactive';

// The presets, as the fields they change: each is a starting point that looks
// finished, for one use, which its button names in index.html.
const PRESETS = {
  offices: {
    height: '50',
    radius: '0.26',
    color: '#39414d',
    backgroundColor: '#0d1117',
    pins: '40.71, -74.01, New York\n51.51, -0.13, London\n-23.55, -46.63, São Paulo\n1.35, 103.82, Singapore\n-33.87, 151.21, Sydney',
    'svgOptions.color': '#ff7a3d',
    'svgOptions.radius': '0.7',
    avoidOuterPins: 'on',
    title: 'Our offices',
  },
  markets: {
    color: '#b9b4a9',
    countryColors:
      'USA #0969da\nCAN #0969da\nBRA #0969da\nGBR #0969da\nDEU #0969da\nIND #0969da\nAUS #0969da',
    title: 'The countries we ship to',
  },
  continent: {
    height: '40',
    'region.lat.min': '-36',
    'region.lat.max': '38',
    'region.lng.min': '-19',
    'region.lng.max': '53',
    shape: 'hexagon',
    radius: '0.46',
    color: '#c2410c',
    title: 'Africa',
  },
  country: {
    countries: 'JPN',
    grid: 'vertical',
    radius: '0.36',
    pins: '35.68, 139.69, Tokyo\n34.69, 135.5, Osaka\n43.06, 141.35, Sapporo\n33.59, 130.4, Fukuoka',
    'svgOptions.color': '#e8590c',
    title: 'Our stores in Japan',
  },
  globe: {
    draw: 'globe',
    'center.lat': '30',
    'center.lng': '-30',
    'limb.size': '0.4',
    'limb.opacity': '0.35',
    outline: 'on',
    pins: '51.51, -0.13, London\n40.71, -74.01, New York\n-23.55, -46.63, São Paulo\n6.52, 3.38, Lagos',
    'svgOptions.color': '#e8590c',
    arcs: '51.51, -0.13, 40.71, -74.01\n51.51, -0.13, -23.55, -46.63\n51.51, -0.13, 6.52, 3.38',
    arcColor: '#e8590c',
    speed: '6',
    title: 'Routes from London',
  },
};

const form = document.getElementById('controls');
const preview = document.getElementById('preview');
const status = document.getElementById('status');
const code = document.getElementById('code');
const copied = document.getElementById('copied');
const region = [...form.querySelectorAll('[name^="region."]')];
const centre = [...form.querySelectorAll('[name^="center."]')];
const tip = document.getElementById('tip');

// The mode, map or globe: the form's "Draw" field. A field belongs to it
// unless it, or a part of the form around it, is marked with the other one;
// styles.css hides the fields of the other mode. The names are `draw`, not
// `mode`: the buttons above the form (globe.js) own `data-mode` and
// "#mode=globe" for the WebGL globe.
const mode = () => form.elements.draw.value;
const inMode = (el) => {
  const owner = el.closest('[data-draw]');
  return !owner || owner.dataset.draw === mode();
};

// The tooltip of the preview's pins and countries. The listener is on the
// preview, so it keeps working each time the map is drawn again inside it.
// A turning globe is drawn again on each frame, so it has no tooltip.
interactive(preview, {
  onHover(target) {
    tip.hidden = !target || mode() !== 'map';
    if (tip.hidden) return;
    tip.textContent = target.label ?? target.country ?? `pin ${target.index}`;
    const box = target.element.getBoundingClientRect();
    const origin = tip.offsetParent.getBoundingClientRect();
    tip.style.left = `${box.left + box.width / 2 - origin.left}px`;
    tip.style.top = `${box.top - origin.top}px`;
  },
});

// The fields whose text is not the option's value as it is. The text comes
// trimmed, so splitting on line breaks leaves no empty line.
const PARSE = {
  countries: (text) => text.toUpperCase().match(/[^\s,]+/g) ?? [],
  countryColors: (text) =>
    Object.fromEntries(
      text.split(/\s*\n\s*/).map((line) => {
        const [id, ...color] = line.split(/[\s:]+/);
        return [id.toUpperCase(), color.join(' ')];
      }),
    ),
  pins: (text) =>
    text.split(/\s*\n\s*/).map((line) => {
      const [lat, lng, ...name] = line.split(',');
      const pin = { lat: parseFloat(lat), lng: parseFloat(lng) };
      if (name.length) pin.label = name.join(',').trim();
      return pin;
    }),
  arcs: (text) =>
    text.split(/\s*\n\s*/).map((line) => {
      const [fromLat, fromLng, toLat, toLng] = line.split(',').map(parseFloat);
      return {
        from: { lat: fromLat, lng: fromLng },
        to: { lat: toLat, lng: toLng },
      };
    }),
};

// A control's value, or undefined while it holds the library's default: each
// control starts at it. height and width (data-keep) have no default.
const valueOf = (el) => {
  if (el.type === 'radio' || el.type === 'checkbox') {
    if (!el.checked || el.defaultChecked) return undefined;
    return el.type === 'radio' ? el.value : true;
  }
  const text = el.value.trim();
  const kept = el.value !== el.defaultValue || 'keep' in el.dataset;
  if (!text || !kept) return undefined;
  if (el.type === 'number' || el.type === 'range') return Number(text);
  return PARSE[el.name] ? PARSE[el.name](text) : text;
};

const set = (target, path, value) => {
  const keys = path.split('.');
  const last = keys.pop();
  for (const key of keys) target = target[key] ??= {};
  target[last] = value;
};

// The options of each call, from the fields of the mode. A region needs all
// four bounds: a bound left empty is the one of the map drawn before, which
// its placeholder shows. A globe's centre needs both of its fields the same
// way.
const read = () => {
  const calls = { map: {}, svg: {}, pin: {}, arc: {}, spin: {} };
  for (const el of form.querySelectorAll(
    '[data-call] [name]:not([name^="region."]):not([name^="center."])',
  )) {
    if (!inMode(el)) continue;
    const value = valueOf(el);
    const call = el.closest('[data-call]').dataset.call;
    if (value !== undefined) set(calls[call], el.name, value);
  }
  const [bounds, call] = mode() === 'map' ? [region, 'map'] : [centre, 'svg'];
  if (bounds.some((el) => el.value)) {
    for (const el of bounds) {
      set(calls[call], el.name, Number(el.value || el.placeholder));
    }
  }
  const { pins = [], svgOptions } = calls.pin;
  if (svgOptions) for (const pin of pins) pin.svgOptions = svgOptions;
  const { arcs = [], arcColor, arcOptions } = calls.arc;
  const arcStyle = { ...arcOptions, ...(arcColor && { color: arcColor }) };
  if (Object.keys(arcStyle).length) {
    for (const arc of arcs) arc.svgOptions = arcStyle;
  }
  return { map: calls.map, svg: calls.svg, pins, arcs, spin: calls.spin };
};

// The options as JavaScript: an object stays on one line while it is short.
const quote = (text) => `'${text.replace(/[\\']/g, '\\$&')}'`;
const literal = (value, indent = '') => {
  if (typeof value === 'string') return quote(value);
  if (Array.isArray(value))
    return `[${value.map((v) => literal(v)).join(', ')}]`;
  if (typeof value !== 'object') return String(value);
  const entries = Object.entries(value).map(
    ([key, v]) =>
      `${/^[a-z_$][\w$]*$/i.test(key) ? key : quote(key)}: ${literal(v, `${indent}  `)}`,
  );
  const flat = entries.length ? `{ ${entries.join(', ')} }` : '';
  if (flat.length + indent.length <= 56 && !flat.includes('\n')) return flat;
  return `{\n${entries.map((e) => `${indent}  ${e},\n`).join('')}${indent}}`;
};

// The fields that differ from their defaults, as URL parameters: the hash of
// a link that draws the same map. A <select> has no defaultValue: its
// default is its first option, whose value is ''.
const state = () => {
  const params = new URLSearchParams();
  for (const el of form.querySelectorAll('[name]')) {
    if (el.type === 'radio' || el.type === 'checkbox') {
      if (el.checked && !el.defaultChecked) params.set(el.name, el.value);
    } else if (el.value !== (el.defaultValue ?? '')) {
      params.set(el.name, el.value);
    }
  }
  return params;
};

// The defaults, then the given fields; a name no field has is skipped. The
// reset event draws the map, after these fields are set.
const apply = (params) => {
  form.reset();
  for (const [name, value] of params) {
    const field = form.elements[name];
    if (field instanceof RadioNodeList) field.value = value;
    else if (field?.type === 'checkbox') field.checked = true;
    else if (field) field.value = value;
  }
};

// Only a hash with settings is ours: a link to #playground stays as it is,
// and a hash of the globe mode (globe.js) is the globe's.
const globeHash = () => location.hash.startsWith('#mode=globe');
const fromHash = () => {
  if (location.hash.includes('=') && !globeHash()) {
    apply(new URLSearchParams(location.hash.slice(1)));
    return true;
  }
};

// The hash follows the form once it stops changing: Safari refuses more than
// 100 history changes in 30 seconds, and a dragged slider makes more.
// `saving` is the save that waits, if one does.
let saving;
const save = () => {
  saving = undefined;
  if (globeHash()) return;
  const hash = state().toString();
  if (!hash && !location.hash.includes('=')) return;
  const url = hash ? `#${hash}` : location.pathname + location.search;
  history.replaceState(null, '', url);
};

// The SVG the copy and download buttons take: the map drawn, or the frame of
// the globe on show.
let svgText = () => '';

const drawMap = (options) => {
  code.textContent = [
    "import { DottedMap } from 'dotted-world-map';\n",
    `const map = new DottedMap(${literal(options.map)});`,
    ...options.pins.map((pin) => `map.addPin(${literal(pin)});`),
    ...options.arcs.map((arc) => `map.addArc(${literal(arc)});`),
    `const svg = map.getSVG(${literal(options.svg)});`,
  ].join('\n');
  const start = performance.now();
  const map = new DottedMap(options.map);
  for (const pin of options.pins) map.addPin(pin);
  for (const arc of options.arcs) map.addArc(arc);
  const markup = map.getSVG(options.svg);
  svgText = () => markup;
  preview.innerHTML = markup;
  status.textContent = `${map.getPoints().length.toLocaleString('en')} points, ${Math.round(markup.length / 1000)} kB, drawn in ${Math.round(performance.now() - start)} ms`;
  // The placeholders show what the library chose for the empty fields.
  const { image } = map;
  for (const el of region) {
    const [, axis, bound] = el.name.split('.');
    el.placeholder = +image.region[axis][bound].toFixed(2);
  }
  form.elements.width.placeholder = image.width;
  form.elements.height.placeholder = image.height;
};

// The globe entry, loaded the first time a globe is drawn, and the `spin` of
// the globe on show.
let globeEntry;
let spinner;
const stopSpinning = () => {
  spinner?.stop();
  spinner = undefined;
  preview.style.touchAction = '';
  preview.style.cursor = '';
};

const drawGlobe = (options) => {
  if (!globeEntry) {
    status.textContent = 'Loading the globe…';
    import('dotted-world-map/globe').then(
      (entry) => {
        globeEntry = entry;
        draw();
      },
      (error) => (status.textContent = error.message),
    );
    return;
  }
  // The globe on show stops first: if these options throw, its last frame
  // stays, marked stale, and the status keeps the error.
  stopSpinning();
  const { DottedGlobe, spin } = globeEntry;
  const globe = new DottedGlobe(options.map);
  for (const pin of options.pins) globe.addPin(pin);
  for (const arc of options.arcs) globe.addArc(arc);
  let center = { lat: 0, lng: 0, ...options.svg.center };
  const settings = () => ({
    ...options.svg,
    center: { lat: +center.lat.toFixed(2), lng: +center.lng.toFixed(2) },
  });
  const showCode = () => {
    code.textContent = [
      "import { DottedGlobe, spin } from 'dotted-world-map/globe';\n",
      `const globe = new DottedGlobe(${literal(options.map)});`,
      ...options.pins.map((pin) => `globe.addPin(${literal(pin)});`),
      ...options.arcs.map((arc) => `globe.addArc(${literal(arc)});`),
      '// The SVG string, on a server or in a browser:',
      `const svg = globe.getSVG(${literal(settings())});`,
      '// In a browser: drawn into an element, and turned by dragging and',
      '// on its own.',
      `spin(element, globe, ${literal({ ...settings(), ...options.spin })});`,
    ].join('\n');
  };
  // Each frame moves the centre: its fields, the code and the address follow
  // it, but not a field being typed in. The status counts the frames drawn
  // in each second.
  let about = '';
  let frames = 0;
  let since = performance.now();
  const onFrame = (now) => {
    center = now;
    for (const el of centre) {
      if (el !== document.activeElement) {
        el.value = +center[el.name.slice(7)].toFixed(2);
      }
    }
    showCode();
    // A turning globe never stops changing, so the address follows it at
    // most once a second, and a save already waiting is left to run.
    if (saving === undefined) saving = setTimeout(save, 1000);
    frames += 1;
    const elapsed = performance.now() - since;
    if (about && elapsed >= 1000) {
      status.textContent = `${about}, ${Math.round((frames * 1000) / elapsed)} frames a second`;
      frames = 0;
      since = performance.now();
    }
  };
  const start = performance.now();
  spinner = spin(preview, globe, { ...options.svg, ...options.spin, onFrame });
  // Only a globe that drew its first frame is the one on show.
  svgText = () => globe.getSVG(settings());
  const took = performance.now() - start;
  const markup = preview.innerHTML;
  about = `${markup.split('h0').length - 1} dots, ${Math.round(markup.length / 1000)} kB a frame`;
  status.textContent = `${about}, drawn in ${Math.round(took)} ms`;
};

const draw = () => {
  clearTimeout(saving);
  saving = setTimeout(save, 300);
  form.dataset.draw = mode();
  for (const [field, output] of [
    ['radius', 'radius-value'],
    ['limb.size', 'limb-size-value'],
    ['limb.opacity', 'limb-opacity-value'],
  ]) {
    form.elements[output].value = form.elements[field].value;
  }
  copied.textContent = '';
  // The element under the tooltip is drawn again, or the globe is shown.
  tip.hidden = true;
  const options = read();
  form.elements['svgOptions.radius'].placeholder =
    2 * (options.svg.radius ?? 0.3);
  try {
    if (mode() === 'globe') {
      drawGlobe(options);
    } else {
      stopSpinning();
      drawMap(options);
    }
    form.querySelector('[aria-invalid]')?.removeAttribute('aria-invalid');
    preview.parentElement.classList.remove('stale');
  } catch (error) {
    // The mark stays on the field that broke the map first.
    status.textContent = error.message;
    preview.parentElement.classList.add('stale');
    if (!form.querySelector('[aria-invalid]')) {
      changed?.setAttribute('aria-invalid', 'true');
    }
  }
};

// One drawing a frame, however fast the input events come.
let changed;
let frame;
const schedule = (event) => {
  changed = event.type === 'input' ? event.target : undefined;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(draw);
};
form.addEventListener('input', schedule);
form.addEventListener('reset', schedule);
window.addEventListener('hashchange', fromHash);

// globe.js hides this part of the page while the WebGL globe is on show: a
// globe turning here stops then, and turns again when the part shows.
const part = document.getElementById('map-play');
new MutationObserver(() => {
  if (part.hidden) stopSpinning();
  else if (mode() === 'globe') draw();
}).observe(part, { attributeFilter: ['hidden'] });

for (const button of document.querySelectorAll('[data-preset]')) {
  button.addEventListener('click', () =>
    apply(new URLSearchParams(PRESETS[button.dataset.preset])),
  );
}

const copy = (id, text, fallback) =>
  document.getElementById(id).addEventListener('click', () =>
    navigator.clipboard.writeText(text()).then(
      () => (copied.textContent = 'Copied.'),
      () => (copied.textContent = `Not copied: ${fallback}.`),
    ),
  );
copy('copy', () => code.textContent, 'select the code to copy it');
copy('copy-svg', () => svgText(), 'download the SVG instead');

document.getElementById('download').addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([svgText()], { type: 'image/svg+xml' }),
  );
  link.download = 'dotted-map.svg';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href));
});

if (!fromHash()) draw();
