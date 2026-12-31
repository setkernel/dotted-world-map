// Measures every number the README and the site quote, the same way each time,
// and compares them with dotted-map, svg-dotted-map and cobe at pinned versions.
// Usage: npm run build && node scripts/measure.mjs
// Prints one Markdown report and writes the same to docs/numbers.md
// (generated; re-run instead of editing). The alternatives are fetched from the
// npm registry into a temporary directory at run time and removed after, so
// package.json and the lockfile never change. Without the registry, their cells
// read "not measured": no number is kept from an earlier run.
// The frame time of the WebGL globes is measured in headless Chromium, driven
// by playwright-core, which is fetched the same way. Chromium is not: install
// it once with `npx playwright-core@1.65.2 install chromium-headless-shell`.
// Without it, the frame time cells read "not measured".
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { build } from 'tsup';

const root = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(root, 'docs', 'numbers.md');
const RUNS = 5;
const HEIGHTS = [60, 100];
const PRECOMPUTED = { height: 60 };
const COUNTRY = 'FRA';
// The frame time: cobe's README options on a 1000 × 1000 canvas at
// devicePixelRatio 2, each frame an `update({ phi })` and a 1-pixel
// readPixels that waits for the drawing, in software WebGL (SwiftShader) so a
// machine's GPU does not change the number.
const FRAMES = 200;
const WARM_UP = 20;
const PLAYWRIGHT = '1.65.2';
const GLOBE = {
  devicePixelRatio: 2,
  width: 1000,
  height: 1000,
  phi: 0,
  theta: 0,
  dark: 0,
  diffuse: 1.2,
  scale: 1,
  mapSamples: 16000,
  mapBrightness: 6,
  baseColor: [0.3, 0.3, 0.3],
  markerColor: [1, 0.5, 1],
  glowColor: [1, 1, 1],
  offset: [0, 0],
  markers: [
    { location: [37.7595, -122.4367], size: 0.03 },
    { location: [40.7128, -74.006], size: 0.1, color: [1, 0, 0] },
  ],
  arcs: [{ from: [37.7595, -122.4367], to: [40.7128, -74.006] }],
  arcColor: [1, 0.5, 1],
  arcWidth: 0.5,
  arcHeight: 0.3,
  markerElevation: 0.02,
  // Software WebGL is what this measures: ours would draw SVG without this.
  context: { failIfMajorPerformanceCaveat: false },
};
const SVG_MAPS = [
  ['world, height 60, circles', { height: 60 }, {}],
  ['world, height 60, hexagons', { height: 60 }, { shape: 'hexagon' }],
  [
    `one country (${COUNTRY}), height 60, circles`,
    { height: 60, countries: [COUNTRY] },
    {},
  ],
];
// The globe's frames: `getSVG({ center })` from 20° N, its longitude turned a
// degree a frame, as `spin` turns it.
const GLOBE_FRAMES = 360;
const GLOBE_CENTER = { lat: 20, lng: 0 };
// `like`: the same API as ours, so its SVG and grid time are measured with the
// same calls. `na`: why the SVG and grid cells of the others read "n/a".
// `createMap`: its main entry is the API of our `svg-dotted-map` entry.
// `globe`: its main entry draws a globe, as our `globe` entry does.
// `createGlobe`: its main entry is the API of our `webgl` entry.
const ALTERNATIVES = [
  { name: 'dotted-map', version: '3.1.0', like: true },
  {
    name: 'svg-dotted-map',
    version: '2.1.0',
    createMap: true,
    na: 'returns an array of points and leaves drawing them to the caller: it makes no SVG and has no precomputed map',
  },
  {
    name: 'cobe',
    version: '2.1.0',
    globe: true,
    createGlobe: true,
    na: 'draws a WebGL globe on a canvas: it makes no SVG and builds no grid of this kind',
  },
];

const readJSON = (path) => JSON.parse(readFileSync(path, 'utf8'));
const sizes = (buffer) => ({
  bytes: buffer.length,
  gzip: gzipSync(buffer).length,
  brotli: brotliCompressSync(buffer).length,
});
const median = (values) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
};
// npm: the one that started this script under `npm run`, else the npm that
// ships beside this Node, else npm from PATH.
const npmCli = [
  process.env.npm_execpath,
  join(
    dirname(process.execPath),
    '..',
    'lib',
    'node_modules',
    'npm',
    'bin',
    'npm-cli.js',
  ),
].find((path) => path?.endsWith('npm-cli.js') && existsSync(path));
const npm = npmCli ? [process.execPath, npmCli] : ['npm'];

// The ESM file a bundler or `import` loads for the package's main entry.
const esmEntry = (pkg) => {
  const main = pkg.exports?.['.'] ?? pkg.exports;
  const target = typeof main === 'string' ? main : main?.import;
  return (
    (typeof target === 'string' ? target : target?.default) ??
    pkg.module ??
    pkg.main ??
    'index.js'
  );
};
// Every JavaScript file the package's `exports` points at.
const exportedFiles = (value) =>
  typeof value === 'string'
    ? /\.[cm]?js$/.test(value)
      ? [value]
      : []
    : Object.values(value ?? {}).flatMap(exportedFiles);
const shipsTypes = (pkg, dir) => {
  const declared =
    pkg.types ??
    pkg.typings ??
    JSON.stringify(pkg.exports ?? {}).match(/"types":"([^"]+)"/)?.[1];
  return declared && existsSync(join(dir, declared)) ? 'yes' : 'no';
};
// Packages under a node_modules folder, nested ones included.
const countInstalled = (modules) =>
  existsSync(modules)
    ? readdirSync(modules)
        .filter((name) => !name.startsWith('.'))
        .flatMap((name) =>
          name.startsWith('@')
            ? readdirSync(join(modules, name)).map((n) =>
                join(modules, name, n),
              )
            : [join(modules, name)],
        )
        .filter((dir) => existsSync(join(dir, 'package.json')))
        .reduce(
          (count, dir) => count + 1 + countInstalled(join(dir, 'node_modules')),
          0,
        )
    : 0;

// The bundle a consumer ships: `entry` and every dependency, minified ESM for
// the browser, built by the repository's tsup with no config file.
let bundles = 0;
const bundle = async (entry, work) => {
  const outDir = join(work, `bundle-${(bundles += 1)}`);
  await build({
    config: false,
    entry: { bundle: entry },
    outDir,
    format: ['esm'],
    platform: 'browser',
    target: 'es2020',
    minify: true,
    noExternal: [/./],
    splitting: false,
    sourcemap: false,
    dts: false,
    silent: true,
  });
  const file = readdirSync(outDir).find((name) => /\.m?js$/.test(name));
  return sizes(readFileSync(join(outDir, file)));
};
// What a consumer of the light entry ships: it, its dependencies and a
// precomputed world map, drawn at the default options. With `projection`,
// the map is drawn in it, and the app imports its maths to place a pin.
const lightBundle = async (lightEntry, mapJSON, work, projection) => {
  const dir = join(work, `light-${(bundles += 1)}`);
  mkdirSync(dir);
  writeFileSync(join(dir, 'map.json'), mapJSON);
  writeFileSync(
    join(dir, 'app.mjs'),
    projection
      ? `import DottedMap, { ${projection} } from ${JSON.stringify(lightEntry)};
import map from './map.json';
export default () => {
  const dottedMap = new DottedMap({ map, projection: ${projection} });
  dottedMap.addPin({ lat: 48.8566, lng: 2.3522 });
  return dottedMap.getSVG();
};
`
      : `import DottedMap from ${JSON.stringify(lightEntry)};
import map from './map.json';
export default () => new DottedMap({ map }).getSVG();
`,
  );
  return bundle(join(dir, 'app.mjs'), work);
};

const svgNumbers = (DottedMap) =>
  SVG_MAPS.map(([, settings, svgSettings]) => {
    const map = new DottedMap(settings);
    const svg = Buffer.from(map.getSVG(svgSettings));
    return { points: map.getPoints().length, ...sizes(svg) };
  });
// Each run is a fresh Node process that imports the entry, then times the
// first `new DottedMap({ height })`, which builds the grid, and a second one,
// which the grid cache serves.
const gridTimes = (entry) =>
  HEIGHTS.map((height) => {
    const script = `import * as lib from ${JSON.stringify(pathToFileURL(entry).href)};
const DottedMap = lib.default ?? lib.DottedMap;
const start = performance.now();
new DottedMap({ height: ${height} });
const built = performance.now();
new DottedMap({ height: ${height} });
console.log(JSON.stringify([built - start, performance.now() - built]));`;
    const runs = Array.from({ length: RUNS }, () =>
      JSON.parse(
        execFileSync(
          process.execPath,
          ['--input-type=module', '--eval', script],
          { encoding: 'utf8' },
        ),
      ),
    );
    return {
      fresh: median(runs.map(([fresh]) => fresh)),
      cached: median(runs.map(([, cached]) => cached)),
    };
  });
// Each run is a fresh Node process that imports the globe entry, times the
// first `new DottedGlobe({ height })`, which builds the sphere's grid, then
// each of GLOBE_FRAMES frames, and gives their median.
const globeTimes = (entry) =>
  HEIGHTS.map((height) => {
    const script = `import { DottedGlobe } from ${JSON.stringify(pathToFileURL(entry).href)};
const start = performance.now();
const globe = new DottedGlobe({ height: ${height} });
const built = performance.now() - start;
const frames = [];
for (let lng = 0; lng < ${GLOBE_FRAMES}; lng += 1) {
  const t = performance.now();
  globe.getSVG({ center: { lat: ${GLOBE_CENTER.lat}, lng: ${GLOBE_CENTER.lng} + lng } });
  frames.push(performance.now() - t);
}
frames.sort((a, b) => a - b);
console.log(JSON.stringify([built, frames[Math.floor(frames.length / 2)]]));`;
    const runs = Array.from({ length: RUNS }, () =>
      JSON.parse(
        execFileSync(
          process.execPath,
          ['--input-type=module', '--eval', script],
          { encoding: 'utf8' },
        ),
      ),
    );
    return {
      built: median(runs.map(([built]) => built)),
      frame: median(runs.map(([, frame]) => frame)),
    };
  });
// The frame at GLOBE_CENTER: its size, and its dots (each is `M x y h0`).
const globeFrames = ({ DottedGlobe }) =>
  HEIGHTS.map((height) => {
    const svg = new DottedGlobe({ height }).getSVG({ center: GLOBE_CENTER });
    return { dots: svg.match(/h0/g).length, ...sizes(Buffer.from(svg)) };
  });

const measureOurs = async (work) => {
  const pkg = readJSON(join(root, 'package.json'));
  const files = [...new Set(exportedFiles(pkg.exports))];
  const missing = files.filter((file) => !existsSync(join(root, file)));
  if (missing.length) {
    throw new Error(`${missing.join(', ')} not built: run npm run build first`);
  }
  const entry = join(root, esmEntry(pkg));
  const lightEntry = join(
    root,
    esmEntry({ exports: pkg.exports['./without-countries'] }),
  );
  const lib = await import(pathToFileURL(entry).href);
  const mapJSON = lib.getMapJSON(PRECOMPUTED);
  const lock = readJSON(join(root, 'package-lock.json'));
  const svgGlobeEntry = join(
    root,
    esmEntry({ exports: pkg.exports['./globe'] }),
  );
  return {
    label: `${pkg.name} ${pkg.version}`,
    entryFile: esmEntry(pkg).replace(/^\.\//, ''),
    entry: sizes(readFileSync(entry)),
    files: files.map((file) => ({
      file: file.replace(/^\.\//, ''),
      ...sizes(readFileSync(join(root, file))),
    })),
    bundle: await bundle(entry, work),
    light: await lightBundle(lightEntry, mapJSON, work),
    lightRobinson: await lightBundle(
      lightEntry,
      lib.getMapJSON({ ...PRECOMPUTED, projection: { name: 'robinson' } }),
      work,
      'robinson',
    ),
    createMap: await bundle(
      join(root, esmEntry({ exports: pkg.exports['./svg-dotted-map'] })),
      work,
    ),
    globe: await bundle(svgGlobeEntry, work),
    globeFrames: globeFrames(await import(pathToFileURL(svgGlobeEntry).href)),
    globeTimes: globeTimes(svgGlobeEntry),
    globeEntry: join(root, esmEntry({ exports: pkg.exports['./webgl'] })),
    createGlobe: await bundle(
      join(root, esmEntry({ exports: pkg.exports['./webgl'] })),
      work,
    ),
    precomputed: sizes(Buffer.from(mapJSON)),
    directDeps: Object.keys(pkg.dependencies ?? {}),
    installed: Object.entries(lock.packages).filter(
      ([path, info]) =>
        path.startsWith('node_modules/') && !info.dev && !info.devOptional,
    ).length,
    types: shipsTypes(pkg, root),
    license: pkg.license ?? 'not set',
    svg: svgNumbers(lib.default),
    times: gridTimes(entry),
  };
};

// Installs `name@version` from the registry into a folder of its own in
// `work`, and returns that folder.
const install = (name, version, work) => {
  const prefix = join(work, name);
  mkdirSync(prefix);
  writeFileSync(join(prefix, 'package.json'), '{ "private": true }\n');
  const [cmd, ...args] = npm;
  execFileSync(
    cmd,
    [
      ...args,
      'install',
      `${name}@${version}`,
      '--prefix',
      prefix,
      '--no-save',
      '--no-package-lock',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      '--omit=dev',
      '--loglevel=error',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'], timeout: 180_000 },
  );
  return prefix;
};

const measureAlternative = async (alt, work) => {
  const prefix = install(alt.name, alt.version, work);
  const dir = join(prefix, 'node_modules', alt.name);
  const pkg = readJSON(join(dir, 'package.json'));
  if (pkg.version !== alt.version) {
    throw new Error(`npm installed ${pkg.version}, not ${alt.version}`);
  }
  const entry = join(dir, esmEntry(pkg));
  const result = {
    entryFile: esmEntry(pkg).replace(/^\.\//, ''),
    entry: sizes(readFileSync(entry)),
    bundle: await bundle(entry, work),
    directDeps: Object.keys(pkg.dependencies ?? {}),
    installed: countInstalled(join(prefix, 'node_modules')) - 1,
    types: shipsTypes(pkg, dir),
    license: pkg.license ?? 'not set in package.json',
  };
  if (alt.createMap) result.createMap = result.bundle;
  if (alt.globe) result.globe = result.bundle;
  if (alt.createGlobe) {
    result.createGlobe = result.bundle;
    result.globeEntry = entry;
  }
  if (alt.like) {
    const lib = await import(pathToFileURL(entry).href);
    const light = join(
      dir,
      esmEntry({ exports: pkg.exports['./without-countries'] }),
    );
    result.light = await lightBundle(light, lib.getMapJSON(PRECOMPUTED), work);
    result.svg = svgNumbers(lib.default);
    result.times = gridTimes(entry);
  }
  return result;
};

// The median time of a frame of each globe, in ms, in the order given:
// `entries` are ES module files whose `createGlobe` is named or the
// default export. Each runs in a page of its own, served from memory. The
// function given to page.evaluate runs in the page.
/* global document, performance */
const frameTimes = async (entries, work) => {
  const prefix = install('playwright-core', PLAYWRIGHT, work);
  const { chromium } = await import(
    pathToFileURL(join(prefix, 'node_modules', 'playwright-core', 'index.mjs'))
      .href
  );
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const times = [];
    for (const entry of entries) {
      const page = await browser.newPage();
      await page.route('http://measure.invalid/**', (route) =>
        route.request().url().endsWith('/globe.js')
          ? route.fulfill({
              contentType: 'text/javascript',
              body: readFileSync(entry),
            })
          : route.fulfill({
              contentType: 'text/html',
              body: '<canvas style="width:500px;height:500px"></canvas>',
            }),
      );
      await page.goto('http://measure.invalid/');
      times.push(
        await page.evaluate(
          async ([options, frames, warmUp]) => {
            const lib = await import('/globe.js');
            const createGlobe = lib.createGlobe ?? lib.default;
            const canvas = document.querySelector('canvas');
            const globe = createGlobe(canvas, options);
            if (canvas.style.display === 'none') {
              throw new Error('the globe was not drawn with WebGL');
            }
            const gl =
              canvas.getContext('webgl2') ?? canvas.getContext('webgl');
            const pixel = new Uint8Array(4);
            const samples = [];
            for (let i = 0; i < warmUp + frames; i += 1) {
              const start = performance.now();
              globe.update({ phi: i * 0.01 });
              gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
              if (i >= warmUp) samples.push(performance.now() - start);
            }
            globe.destroy();
            samples.sort((a, b) => a - b);
            return samples[Math.floor(samples.length / 2)];
          },
          [GLOBE, FRAMES, WARM_UP],
        ),
      );
      await page.close();
    }
    return times;
  } finally {
    await browser.close();
  }
};

// `node scripts/measure.mjs --compare <before.md> <after.md>` measures
// nothing: it reads two reports this script wrote, names each byte count of
// this package that grew by more than GROWTH_LIMIT and exits 1 when one did.
// Timings vary by machine, so it prints them and never fails on them. The
// release PR runs it against the docs/numbers.md of main.
const GROWTH_LIMIT = 0.02;
// Each cell of this package's tables, keyed by section, row and column: a
// byte count, or a timing. The alternatives table keeps only our column.
const reportCells = (markdown) => {
  const cells = new Map();
  let heading = '';
  let head = null;
  for (const line of markdown.split('\n')) {
    if (line.startsWith('#')) heading = line.replace(/^#+\s*/, '');
    if (!line.startsWith('|')) {
      head = null;
      continue;
    }
    const row = line
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim());
    if (!head) {
      head = row.map((name) => (name.endsWith('(ours)') ? 'ours' : name));
      continue;
    }
    if (row.every((cell) => /^-*:?$/.test(cell))) continue;
    const ourColumn = head.indexOf('ours');
    row.forEach((value, i) => {
      if (i === 0 || (ourColumn > 0 && i !== ourColumn)) return;
      const key = `${heading} › ${row[0]} › ${head[i]}`;
      if (/^\d+(\.\d+)? ms$/.test(value)) {
        cells.set(key, { timing: value });
      } else if (
        /^\d+$/.test(value) &&
        /bytes|gzip|brotli/.test(`${row[0]} ${head[i]}`)
      ) {
        cells.set(key, { bytes: Number(value) });
      }
    });
  }
  return cells;
};
const compareReports = (beforeFile, afterFile) => {
  const before = reportCells(readFileSync(beforeFile, 'utf8'));
  const after = reportCells(readFileSync(afterFile, 'utf8'));
  const grown = [];
  for (const [key, cell] of after) {
    const old = before.get(key);
    if (cell.timing) {
      console.log(
        `timing, not compared: ${key}: ${old?.timing ?? 'new'} → ${cell.timing}`,
      );
    } else if (old?.bytes === undefined) {
      console.log(`new row, not compared: ${key}: ${cell.bytes}`);
    } else if (cell.bytes > old.bytes * (1 + GROWTH_LIMIT)) {
      const growth = ((cell.bytes / old.bytes - 1) * 100).toFixed(1);
      grown.push(`${key}: ${old.bytes} → ${cell.bytes} (+${growth}%)`);
    }
  }
  for (const line of grown) {
    console.error(`grew over ${GROWTH_LIMIT * 100}%: ${line}`);
  }
  if (!grown.length) {
    console.log(`no byte count grew over ${GROWTH_LIMIT * 100}%`);
  }
  return grown.length ? 1 : 0;
};
if (process.argv[2] === '--compare') {
  if (process.argv.length !== 5) {
    console.error(
      'usage: node scripts/measure.mjs --compare <before.md> <after.md>',
    );
    process.exit(2);
  }
  process.exit(compareReports(process.argv[3], process.argv[4]));
}

const work = mkdtempSync(join(tmpdir(), 'dotted-world-map-measure-'));
let ours;
const alternatives = [];
let frameError;
try {
  ours = await measureOurs(work);
  for (const alt of ALTERNATIVES) {
    try {
      alternatives.push({ ...alt, ...(await measureAlternative(alt, work)) });
    } catch (error) {
      const reason = String(error.stderr || error.message)
        .split('\n')
        .find((line) => line.trim())
        ?.trim();
      alternatives.push({ ...alt, error: reason ?? 'unknown error' });
    }
  }
  const globes = [ours, ...alternatives.filter((alt) => alt.globeEntry)];
  try {
    const times = await frameTimes(
      globes.map((r) => r.globeEntry),
      work,
    );
    globes.forEach((r, i) => (r.frame = times[i]));
  } catch (error) {
    frameError = String(error.stderr || error.message)
      .split('\n')
      .find((line) => line.trim())
      ?.trim();
  }
} catch (error) {
  console.error(`measure failed: ${error.message}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
if (!ours) process.exit(1);

// The report.
const ms = (value) => `${value < 1 ? value.toFixed(3) : value.toFixed(1)} ms`;
const changed = git(
  'status',
  '--porcelain',
  '--',
  '.',
  ':(exclude)docs/numbers.md',
);
const commit = git('rev-parse', '--short', 'HEAD');
const table = (head, rows) =>
  [
    `| ${head.join(' | ')} |`,
    `| ${head.map((_, i) => (i ? '---:' : '---')).join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n');
const altLabel = (alt) => `${alt.name} ${alt.version}`;

// One row per number, ours first. `pick` reads it from a result; `lower` says
// a smaller value is better, so the alternatives that beat us can be listed.
const ROWS = [
  ['ESM entry file', (r) => `\`${r.entryFile}\``],
  ['entry: bytes', (r) => r.entry.bytes, true],
  ['entry: gzip bytes', (r) => r.entry.gzip, true],
  ['entry: brotli bytes', (r) => r.entry.brotli, true],
  [
    'main entry bundled with its dependencies, minified: bytes',
    (r) => r.bundle.bytes,
    true,
  ],
  [
    'main entry bundled with its dependencies, minified: gzip bytes',
    (r) => r.bundle.gzip,
    true,
  ],
  [
    'light entry with a precomputed world map at height 60, bundled: gzip bytes',
    (r) => r.light?.gzip,
    true,
  ],
  [
    'svg-dotted-map `createMap` bundled with its dependencies, minified: gzip bytes',
    (r) => r.createMap?.gzip,
    true,
  ],
  [
    'SVG globe `DottedGlobe` bundled with its dependencies, minified: gzip bytes',
    (r) => r.globe?.gzip,
    true,
  ],
  [
    'WebGL globe `createGlobe` bundled with its dependencies, minified: gzip bytes',
    (r) => r.createGlobe?.gzip,
    true,
  ],
  ['runtime dependencies in package.json', (r) => r.directDeps.length, true],
  [
    'packages installed with it (dependencies of dependencies too)',
    (r) => r.installed,
    true,
  ],
  ['types ship', (r) => r.types],
  ['licence field', (r) => r.license],
  ...SVG_MAPS.flatMap(([name], i) => [
    [`SVG, ${name}: points`, (r) => r.svg?.[i].points],
    [`SVG, ${name}: bytes`, (r) => r.svg?.[i].bytes, true],
    [`SVG, ${name}: gzip bytes`, (r) => r.svg?.[i].gzip, true],
  ]),
  ...HEIGHTS.flatMap((height, i) => [
    [
      `world grid, height ${height}: fresh process (median of ${RUNS})`,
      (r) => r.times?.[i].fresh,
      true,
      ms,
    ],
    [
      `world grid, height ${height}: cached second call (median of ${RUNS})`,
      (r) => r.times?.[i].cached,
      true,
      ms,
    ],
  ]),
  [
    `WebGL globe, cobe's README options, 1000 × 1000 at devicePixelRatio 2: frame time in software WebGL (median of ${FRAMES})`,
    (r) => r.frame,
    true,
    ms,
    true,
  ],
].map(([name, pick, lower = false, format = String, frame = false]) => ({
  name,
  pick,
  lower,
  format,
  frame,
}));
// A globe whose frame time could not be measured reads "not measured".
const cell = (row, result) => {
  if (result.error) return 'not measured';
  const value = row.pick(result);
  if (value === undefined && result.globeEntry && row.frame) {
    return 'not measured';
  }
  return value === undefined ? 'n/a' : row.format(value);
};

// Sizes and counts give the same list on every run; timings may not, so they
// get a list of their own.
const better = (timed) =>
  alternatives.flatMap((alt) =>
    alt.error
      ? []
      : ROWS.filter((row) => row.lower && (row.format === ms) === timed)
          .filter(
            (row) =>
              row.pick(alt) !== undefined && row.pick(alt) < row.pick(ours),
          )
          .map(
            (row) =>
              `- **${altLabel(alt)}** is better on ${row.name}: ${row.format(row.pick(alt))} against our ${row.format(row.pick(ours))}.`,
          ),
  );
const list = (lines) =>
  lines.length
    ? lines.join('\n')
    : alternatives.some((alt) => !alt.error)
      ? '- Nowhere, among the alternatives measured.'
      : '- Not known: no alternative was measured.';

const report = `# Numbers

Generated by \`scripts/measure.mjs\`: \`npm run build && node scripts/measure.mjs\`.
Do not edit this file by hand; run the script again. Quote these numbers, and
only these, in the README, the site and the comparison.

- Date: ${new Date().toISOString().slice(0, 10)}
- Commit: ${commit ?? 'unknown (no git)'}${changed ? ', with uncommitted changes' : ''}
- Node: ${process.version}
- Measured: ${ours.label}, the build in the tree, against ${ALTERNATIVES.map(altLabel).join(', ')} from the npm registry at run time

Sizes are in bytes. gzip and brotli are \`node:zlib\` at their default levels.
A bundle is built by the repository's tsup: ESM, minified, for the browser, with
every dependency inside.

## This package

### Published entry files

${table(
  ['file', 'bytes', 'gzip', 'brotli'],
  ours.files.map((f) => [`\`${f.file}\``, f.bytes, f.gzip, f.brotli]),
)}

### What a consumer's bundle pays

${table(
  ['bundle', 'bytes', 'gzip', 'brotli'],
  [
    [
      `\`${ours.entryFile}\` and its dependencies`,
      ours.bundle.bytes,
      ours.bundle.gzip,
      ours.bundle.brotli,
    ],
    [
      '`without-countries`, its dependencies and a precomputed world map at height 60',
      ours.light.bytes,
      ours.light.gzip,
      ours.light.brotli,
    ],
    [
      '`without-countries` with `robinson` imported, to place a pin, its dependencies and a precomputed Robinson world map at height 60',
      ours.lightRobinson.bytes,
      ours.lightRobinson.gzip,
      ours.lightRobinson.brotli,
    ],
    [
      '`svg-dotted-map` (`createMap`, the API of svg-dotted-map) and its dependencies',
      ours.createMap.bytes,
      ours.createMap.gzip,
      ours.createMap.brotli,
    ],
    [
      '`globe` (`DottedGlobe` and `spin`) and its dependencies',
      ours.globe.bytes,
      ours.globe.gzip,
      ours.globe.brotli,
    ],
    [
      '`webgl` (`createGlobe`, the API of cobe) and its dependencies',
      ours.createGlobe.bytes,
      ours.createGlobe.gzip,
      ours.createGlobe.brotli,
    ],
    [
      'the precomputed world map at height 60 alone (`getMapJSON({ height: 60 })`)',
      ours.precomputed.bytes,
      ours.precomputed.gzip,
      ours.precomputed.brotli,
    ],
  ],
)}

### Runtime dependencies

${ours.directDeps.length} in \`package.json\` (${ours.directDeps.map((d) => `\`${d}\``).join(', ') || 'none'});
${ours.installed} packages installed with it, dependencies of dependencies
included (from \`package-lock.json\`).

### SVG output at the default options

\`new DottedMap(settings).getSVG()\`, with \`{ shape: 'hexagon' }\` for hexagons.

${table(
  ['map', 'points', 'bytes', 'gzip'],
  SVG_MAPS.map(([name], i) => [
    name,
    ours.svg[i].points,
    ours.svg[i].bytes,
    ours.svg[i].gzip,
  ]),
)}

### Time to build the world grid

CPU: ${cpus()[0]?.model.trim() ?? 'unknown'}. Timings vary by machine: quote them
as "about" or as a ratio. "Fresh process" is the first \`new DottedMap({ height })\`
in a new Node process; "cached" is the second call in that process.

${table(
  [
    'map',
    `fresh process (median of ${RUNS})`,
    `cached second call (median of ${RUNS})`,
  ],
  HEIGHTS.map((height, i) => [
    `world, height ${height}`,
    ms(ours.times[i].fresh),
    ms(ours.times[i].cached),
  ]),
)}

## Globe

\`dotted-world-map/globe\`: \`new DottedGlobe({ height })\` builds the grid of the
sphere once, and each frame is one \`getSVG({ center })\`. The frames turn the
centre a degree of longitude each, from ${GLOBE_CENTER.lat}° N ${GLOBE_CENTER.lng}° E, ${GLOBE_FRAMES} of them, as
\`spin\` turns a globe. "First globe" is the first \`new DottedGlobe({ height })\`
in a new Node process; "one frame" is the median frame of that process. Both are
the median of ${RUNS} processes, on the CPU above. The frame's size and dots are
those of the view from ${GLOBE_CENTER.lat}° N ${GLOBE_CENTER.lng}° E, at the default options.

${table(
  [
    'globe',
    `first globe, fresh process (median of ${RUNS})`,
    `one frame (median of ${RUNS})`,
    'frame: dots',
    'frame: bytes',
    'frame: gzip bytes',
  ],
  HEIGHTS.map((height, i) => [
    `world, height ${height}`,
    ms(ours.globeTimes[i].built),
    ms(ours.globeTimes[i].frame),
    ours.globeFrames[i].dots,
    ours.globeFrames[i].bytes,
    ours.globeFrames[i].gzip,
  ]),
)}

## Against the alternatives

Each library at its own defaults, with the same calls: \`new DottedMap({ height })\`,
\`getSVG()\` and \`getMapJSON({ height: 60 })\`. dotted-map's default grid is
\`vertical\` and ours is \`diagonal\`, so the points rows give the dot counts.

${table(
  ['', `${ours.label} (ours)`, ...alternatives.map(altLabel)],
  ROWS.map((row) => [
    row.name,
    cell(row, ours),
    ...alternatives.map((alt) => cell(row, alt)),
  ]),
)}

${alternatives
  .map((alt) =>
    alt.error
      ? `- ${altLabel(alt)}: not measured: fetching it failed with "${alt.error}".`
      : alt.na
        ? `- ${altLabel(alt)}: "n/a" because it ${alt.na}.`
        : null,
  )
  .filter(Boolean)
  .join('\n')}
- The frame time is one \`update({ phi })\` and a 1-pixel \`readPixels\`, which waits for the drawing, in headless Chromium with SwiftShader, after ${WARM_UP} frames, with cobe's README markers and arc.${frameError ? ` Not measured: ${frameError}.` : ''}

## Where an alternative is better than us

On size, dependencies and SVG output:

${list(better(false))}

On time, from the timing cells above, which vary between runs and machines:

${list(better(true))}
`;

console.log(report);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, report);
console.error(`wrote ${OUT.slice(root.length)}`);
