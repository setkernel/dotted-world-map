// examples/vue, examples/svelte and examples/astro are copy-paste components
// that no build reads (setkernel/dotted-world-map#230). This test takes the
// script of each one as its framework would, compiles it with TypeScript, and
// runs it against the library's entry with a few lines standing in for the
// framework: Vue's computed and prop macros, Svelte's runes, Astro.props. An
// import of a name the library does not export, or a call to a method it does
// not have, fails here instead of in a user's project.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import * as library from '../src/with-countries.js';

const read = (path: string) =>
  readFileSync(new URL(`../examples/${path}`, import.meta.url), 'utf8');

// The script blocks of a .vue or .svelte file, in order, joined.
const scriptBlocks = (source: string) =>
  [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .join('\n');

// The frontmatter of an .astro file, between its two --- fences.
const frontmatter = (source: string) => {
  const match = source.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) throw new Error('no frontmatter');
  return match[1];
};

// The library as an import sees it: a name it does not export throws.
const dottedWorldMap = new Proxy(library, {
  get(target, name) {
    if (typeof name === 'string' && !(name in target) && name !== 'then') {
      if (name === '__esModule') return true;
      throw new Error(`dotted-world-map has no export ${name}`);
    }
    return Reflect.get(target, name);
  },
});

// Compiles `script` to CommonJS and runs it with `globals` in scope, then
// returns its top-level `svg`. Every import must be one of `modules`.
const run = (
  script: string,
  modules: Record<string, object>,
  globals: Record<string, unknown>,
) => {
  const { outputText } = ts.transpileModule(script, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const require = (name: string) => {
    if (!(name in modules)) throw new Error(`the example imports ${name}`);
    return modules[name];
  };
  const names = Object.keys(globals);
  return new Function(
    'require',
    'exports',
    ...names,
    `${outputText}\nreturn svg;`,
  )(require, {}, ...names.map((name) => globals[name]));
};

type Props = {
  pins?: { lat: number; lng: number; color?: string; label?: string }[];
  countries?: string[];
  height?: number;
  shape?: 'circle' | 'hexagon';
  title?: string;
  class?: string;
  highlight?: Record<string, string>;
};

const vue = (props: Props): string => {
  const script = scriptBlocks(read('vue/DottedMap.vue'));
  const svg = run(
    script,
    {
      vue: {
        computed: (get: () => unknown) => ({
          get value() {
            return get();
          },
        }),
        normalizeClass: (value: unknown) => (value ?? '') as string,
      },
      'dotted-world-map': dottedWorldMap,
    },
    {
      defineProps: () => props,
      withDefaults: (
        given: Record<string, unknown>,
        defaults: Record<string, () => unknown>,
      ) => {
        const merged = { ...given };
        for (const [key, value] of Object.entries(defaults)) {
          if (merged[key] === undefined) {
            merged[key] = typeof value === 'function' ? value() : value;
          }
        }
        return merged;
      },
    },
  ) as { value: string };
  return svg.value;
};

const svelte = (props: Props): string =>
  run(
    scriptBlocks(read('svelte/DottedMap.svelte')),
    { 'dotted-world-map': dottedWorldMap },
    {
      $props: () => props,
      $derived: { by: (get: () => unknown) => get() },
    },
  ) as string;

const astro = (props: Props): string =>
  run(
    frontmatter(read('astro/DottedMap.astro')),
    { 'dotted-world-map': dottedWorldMap },
    { Astro: { props } },
  ) as string;

describe.each([
  ['vue/DottedMap.vue', vue],
  ['svelte/DottedMap.svelte', svelte],
  ['astro/DottedMap.astro', astro],
])('examples/%s', (_, render) => {
  it('draws the world as an <svg> with no props', () => {
    const svg = render({});
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
  });

  it('passes every prop to the library', () => {
    const svg = render({
      countries: ['FRA', 'DEU'],
      height: 30,
      shape: 'hexagon',
      title: 'Offices',
      class: 'map-class',
      highlight: { FRA: '#2563eb' },
      pins: [
        { lat: 48.8566, lng: 2.3522, color: '#f97316', label: 'Paris' },
        { lat: 52.52, lng: 13.405 },
      ],
    });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('<title');
    expect(svg).toContain('Offices');
    expect(svg).toContain('Paris');
    expect(svg).toContain('map-class');
    expect(svg).toContain('data-country="FRA"');
    expect(svg).toContain('#2563eb');
    expect(svg).toContain('#f97316');
    expect(svg).toContain('<polygon');
  });

  it('draws the map the library draws for the same options', () => {
    const map = new library.DottedMap({ height: 30, countries: ['FRA'] });
    map.addPin({ lat: 48.8566, lng: 2.3522, svgOptions: { color: 'red' } });
    const expected = map.getSVG({
      shape: 'hexagon',
      title: 'France',
      description: 'Paris',
      className: 'c',
      countryColors: { FRA: 'blue' },
    });
    expect(
      render({
        countries: ['FRA'],
        height: 30,
        shape: 'hexagon',
        title: 'France',
        class: 'c',
        highlight: { FRA: 'blue' },
        pins: [{ lat: 48.8566, lng: 2.3522, color: 'red', label: 'Paris' }],
      }),
    ).toBe(expected);
  });
});
