// Code written for dotted-map 3.x runs on dotted-world-map with only the
// import changed (setkernel/dotted-world-map#178).
//
// fixtures/dotted-map-3.1.0-readme.jsx.txt is the code of dotted-map 3.1.0's
// README, its blocks one after the other, as published. A `// @@ <name>`
// line starts each example; the README's last block holds two examples, each
// with its own `const map`, so it is two sections. The README's "Specs" block
// is not in it: it is a list of placeholders (`height,`, `color,`), not code
// that runs, so its option objects are below with a value for each.
// fixtures/dotted-map-3.1.0-types.d.ts is dotted-map 3.1.0's published
// `dist/types-F6gvGCSl.d.mts`, unchanged: `npm run typecheck` compiles its
// types against ours.
//
// Where 2.0 differs by design, docs/migrating-from-dotted-map.md says so and
// the last block of tests pins the difference.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, expectTypeOf, it } from 'vitest';
import * as withCountries from '../src/with-countries.js';
import DottedMap, { getMapJSON } from '../src/with-countries.js';
import type {
  MapData,
  Pin,
  Point,
  Region,
  Settings,
  SvgSettings,
} from '../src/with-countries.js';
import * as withoutCountries from '../src/without-countries.js';
import type {
  i as TheirMapData,
  o as TheirPin,
  s as TheirPoint,
  u as TheirRegion,
  t as TheirSettings,
  d as TheirSvgSettings,
} from './fixtures/dotted-map-3.1.0-types';

const published = readFileSync(
  new URL('./fixtures/dotted-map-3.1.0-readme.jsx.txt', import.meta.url),
  'utf8',
);
// The README's examples by name: ['', name, code, name, code, …].
const parts = published.split(/^\/\/ @@ (.+)\n/m);
const examples: Record<string, string> = {};
for (let i = 1; i < parts.length; i += 2) examples[parts[i]] = parts[i + 1];

// Just enough of the JSX runtime that React 17 and later compile JSX to.
type Element = { type: string; props: Record<string, any> };
const jsx = (type: string, props: Record<string, any>): Element => ({
  type,
  props,
});

// Runs the README example `name` with its dotted-map imports switched to
// dotted-world-map, and returns its exports, what it logged and what it wrote.
const run = (name: string, { before = '', after = '', myMap = '' } = {}) => {
  const source = before + examples[name] + after;
  const changed = source.replace(
    /from 'dotted-map(\/without-countries)?'/g,
    "from 'dotted-world-map$1'",
  );
  // Each example imports dotted-map, or (the projection ones) uses the
  // `DottedMap` that `before` imports.
  expect(changed).not.toBe(source);
  const { outputText } = ts.transpileModule(changed, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const logged: string[] = [];
  const written: Record<string, string> = {};
  const modules: Record<string, object> = {
    fs: {
      default: {
        writeFileSync: (path: string, data: string) => {
          written[path] = data;
        },
      },
    },
    'dotted-world-map': withCountries,
    'dotted-world-map/without-countries': withoutCountries,
    './myMap': { default: myMap },
    'react/jsx-runtime': { jsx, jsxs: jsx },
  };
  const require = (module: string) => {
    if (!(module in modules)) throw new Error(`${name} imports ${module}`);
    // An ES module, so that a default import takes its `default`.
    return { __esModule: true, ...modules[module] };
  };
  const console = {
    log: (...values: unknown[]) => logged.push(values.join(' ')),
  };
  const exports: Record<string, any> = {};
  new Function('require', 'exports', 'console', outputText)(
    require,
    exports,
    console,
  );
  return { exports, logged, written };
};

const isSVG = (svg: unknown) => {
  expect(svg).toMatch(/^<svg [^>]*viewBox="[^"]+"/);
  // Dots are drawn as one <path> per country; pins are circles.
  expect(svg).toMatch(/<circle |<polygon |<path d=/);
  expect(svg).toMatch(/<\/svg>$/);
};

describe("dotted-map 3.1.0's README, with only the import changed", () => {
  it('runs Usage: writes an SVG with its pins and colours', () => {
    const { written } = run('usage');
    expect(Object.keys(written)).toEqual(['./map.svg']);
    const svg = written['./map.svg'];
    isSVG(svg);
    expect(svg).toContain('<g fill="#423B38">');
    // A dot of radius 0.22, drawn as two arcs in its country's path.
    expect(svg).toMatch(/a\.22\.22 0 1 0 \.44 0/);
    expect(svg).toContain('fill="#020300"');
    expect(svg).toMatch(/<circle [^>]*r="0.4" fill="#d6ff79" data-index="\d+"\/>/);
    expect(svg).toMatch(/<circle [^>]*r="0.4" fill="#fffcf2" data-index="\d+"\/>/);
  });

  it('runs Precomputing the map: logs the JSON of the map', () => {
    const { logged } = run('precompute');
    expect(logged).toHaveLength(1);
    expect(JSON.parse(logged[0])).toMatchObject({
      grid: 'diagonal',
      height: 60,
    });
    expect(logged[0]).toBe(getMapJSON({ height: 60, grid: 'diagonal' }));
  });

  it('runs its React component on the map that the step before logged', () => {
    const [myMap] = run('precompute').logged;
    const MyComponent = run('component', { myMap }).exports.default;
    const div = MyComponent();
    expect(div.type).toBe('div');
    const img = div.props.children;
    expect(img.type).toBe('img');
    const prefix = 'data:image/svg+xml;utf8,';
    expect(img.props.src.startsWith(prefix)).toBe(true);
    const svg = decodeURIComponent(img.props.src.slice(prefix.length));
    isSVG(svg);
    expect(svg).toContain('<g fill="#423B38">');
    expect(svg).toMatch(/<circle [^>]*r="0.4" fill="#d6ff79" data-index="\d+"\/>/);
  });

  // The projection examples have no import of their own: they use the
  // `DottedMap` of the README's Specs block, `import DottedMap from
  // 'dotted-map'`. Each draws its own projection, not Web Mercator: the map is
  // the one with the example's settings, and not the one without `projection`.
  it.each([
    ['projection', { grid: 'diagonal' as const, projection: { name: 'robinson' as const } }],
    [
      'projection-orthographic',
      { grid: 'diagonal' as const, projection: { name: 'orthographic' as const, center: { lat: 40, lng: -100 } } },
    ],
    ['projection-pacific', { projection: { name: 'robinson' as const, center: { lat: 0, lng: 150 } } }],
  ])('runs %s, and draws its projection', (name, settings) => {
    const { exports } = run(name, {
      before: "import DottedMap from 'dotted-map';\n",
      after: '\nexport { map };\n',
    });
    const svg = exports.map.getSVG();
    isSVG(svg);
    expect(svg).toBe(new DottedMap({ height: 60, ...settings }).getSVG());
    const { projection: _, ...mercator } = settings;
    expect(svg).not.toBe(new DottedMap({ height: 60, ...mercator }).getSVG());
  });
});

// The option objects of the README's Specs block, with a value for each
// placeholder and each alternative it names. `satisfies` has
// `npm run typecheck` compile them against our types.
const specs = {
  settings: [
    { height: 20 },
    { width: 40 },
    { height: 20, countries: ['FRA'] },
    {
      height: 20,
      region: { lat: { min: 34, max: 71 }, lng: { min: -25, max: 45 } },
    },
    { height: 20, grid: 'vertical' },
    { height: 20, grid: 'diagonal', avoidOuterPins: false },
    { height: 20, avoidOuterPins: true },
  ] satisfies Settings[],
  pins: [
    { lat: 48.8534, lng: 2.3488 },
    {
      lat: 40.73061,
      lng: -73.935242,
      svgOptions: { color: '#d6ff79', radius: 0.4 },
      data: { city: 'New York' },
    },
  ] satisfies Pin[],
  svg: [
    {},
    { shape: 'circle' },
    { shape: 'hexagon' },
    { backgroundColor: '#020300', color: '#423B38', radius: 0.5 },
  ] satisfies SvgSettings[],
};

describe("dotted-map 3.1.0's documented options, on our types", () => {
  it.each(specs.settings)(
    "runs the Specs block's calls with %o",
    (settings) => {
      const map = new DottedMap(settings);
      for (const pin of specs.pins) map.addPin(pin);
      const points = map.getPoints();
      expect(points.length).toBeGreaterThan(0);
      for (const point of points) {
        expect(point).toEqual(
          expect.objectContaining({
            x: expect.any(Number),
            y: expect.any(Number),
          }),
        );
      }
      for (const options of specs.svg) isSVG(map.getSVG(options));
      expect(JSON.parse(getMapJSON(settings))).toMatchObject({ version: 2 });
    },
  );

  it('takes the option types that dotted-map publishes', () => {
    // The settings of `new DottedMap`, but `projection` (pinned below).
    expectTypeOf<Omit<TheirSettings, 'projection'>>().toExtend<Settings>();
    expectTypeOf<TheirRegion>().toExtend<Region>();
    expectTypeOf<TheirPin>().toExtend<Pin>();
    expectTypeOf<TheirSvgSettings>().toExtend<SvgSettings>();
    // What a map gives back fits dotted-map's types.
    expectTypeOf<ReturnType<DottedMap['getPoints']>>().toExtend<TheirPoint[]>();
    expectTypeOf<ReturnType<DottedMap['getSVG']>>().toEqualTypeOf<string>();
  });
});

describe('where 2.0 differs from dotted-map 3.1.0 by design', () => {
  // Each test is a row of docs/migrating-from-dotted-map.md.
  const map = new DottedMap({ height: 60 });
  const svg = map.getSVG();

  it("Grid: defaults to 'diagonal', not 'vertical'", () => {
    expect(JSON.parse(getMapJSON({ height: 60 })).grid).toBe('diagonal');
    expect(svg).toBe(new DottedMap({ height: 60, grid: 'diagonal' }).getSVG());
    expect(svg).not.toBe(
      new DottedMap({ height: 60, grid: 'vertical' }).getSVG(),
    );
  });

  it('Dot size: radius defaults to 0.3, not 0.5', () => {
    // Each dot is two arcs of its radius in its country's path.
    const radii = new Set([...svg.matchAll(/a(\S+?) 0 1 0/g)].map((arc) => arc[1]));
    expect(radii).toEqual(new Set(['.3.3']));
  });

  it("Hexagon size: radius reaches a side's middle, not a corner", () => {
    // A hexagon's path starts at its top corner; the first side goes to the
    // right-hand upright side, half the hexagon's width across.
    const hexagon = map
      .getSVG({ shape: 'hexagon', radius: 1 })
      .match(/<path d="M[^l]+l([\d.]+)[ -]/)![1];
    // Two sides are upright: the hexagon is 2 × radius wide (dotted-map's
    // is 2 × 1.732 × radius).
    expect(2 * Number(hexagon)).toBe(2);
  });

  it("Colour: defaults to currentColor, not 'current'", () => {
    expect(svg).toContain('<g fill="currentColor">');
  });

  it("Pin size: a pin has twice the map's radius", () => {
    const pinned = new DottedMap({ height: 60 });
    pinned.addPin({ lat: 48.8534, lng: 2.3488 });
    expect(pinned.getSVG()).toMatch(
      /<g data-pin=""><circle [^>]* r="0.6" data-index="0"\/>/,
    );
  });

  it('World crop: longitude -179 to 179, 126 units wide at height 60', () => {
    expect(map.image.region.lng).toEqual({ min: -179, max: 179 });
    expect(map.image.width).toBe(126);
    const cropped = new DottedMap({
      height: 60,
      region: { lat: { min: -56, max: 71 }, lng: { min: -168, max: 168 } },
    });
    expect(cropped.image.width).toBe(118);
  });

  it('avoidOuterPins: a pin on land is placed, one at sea is not', () => {
    const avoiding = new DottedMap({ height: 60, avoidOuterPins: true });
    expect(avoiding.addPin({ lat: 48.8534, lng: 2.3488 })).toBeDefined();
    expect(avoiding.addPin({ lat: 0, lng: -150 })).toBeUndefined();
  });

  it('viewBox: starts at -0.5 -0.5', () => {
    expect(svg).toMatch(/^<svg viewBox="-0\.5 -0\.5 /);
  });

  it('projection: in the types, and drawn at run time', () => {
    const robinson: Settings = { height: 60, projection: { name: 'robinson' } };
    expect(new DottedMap(robinson).getSVG()).not.toBe(svg);
  });

  it('Precomputed maps: a map from dotted-map is not a map of 2.0', () => {
    expectTypeOf<TheirMapData>().not.toExtend<MapData>();
  });

  it('addPin: may return undefined, so its type has undefined', () => {
    expectTypeOf<ReturnType<DottedMap['addPin']>>().toEqualTypeOf<
      Point | undefined
    >();
    expectTypeOf<ReturnType<DottedMap['addPin']>>().not.toExtend<TheirPoint>();
  });
});
