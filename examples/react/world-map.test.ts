// examples/react/world-map.tsx is Aceternity's World Map with our arcs
// (setkernel/dotted-world-map#180). The test compiles the file as a consumer
// would, with TypeScript, runs it against the library's source, and reads what
// it renders. A minimal JSX runtime stands in for React: the component has no
// hooks, so an element is its type and its props.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { DottedMap } from '../../src/with-countries.js';

type Element = { type: string; props: Record<string, unknown> };
const jsx = (type: string, props: Record<string, unknown>): Element => ({
  type,
  props,
});

const source = readFileSync(
  new URL('./world-map.tsx', import.meta.url),
  'utf8',
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
});
const modules: Record<string, object> = {
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'dotted-world-map': { DottedMap },
};
const exports: Record<string, unknown> = {};
new Function('require', 'exports', outputText)((name: string) => {
  if (!(name in modules)) throw new Error(`world-map.tsx imports ${name}`);
  return modules[name];
}, exports);
const { WorldMap, defaultDots } = exports as {
  WorldMap: (props: object) => Element;
  defaultDots: unknown[];
};

const render = (props: object = {}) => {
  const rendered = WorldMap(props).props as {
    style: Record<string, string>;
    dangerouslySetInnerHTML: { __html: string };
  };
  return {
    style: rendered.style,
    svg: rendered.dangerouslySetInnerHTML.__html,
  };
};

describe('WorldMap', () => {
  it("draws one arc path for each of Aceternity's default dots, in currentColor, with a CSS animation", () => {
    const { svg, style } = render();
    expect(defaultDots).toHaveLength(6);
    const arcs = svg.match(/<g data-arc=""[^>]*>(.*?)<\/g>/)?.[1] ?? '';
    expect(arcs.match(/<path /g)).toHaveLength(defaultDots.length);
    expect(svg).toMatch(/<g data-arc="" [^>]*stroke="currentColor"/);
    expect(svg).toContain('animation:dwm-draw 1s');
    expect(svg).toContain('@keyframes dwm-draw');
    expect(svg).not.toContain('<script');
    expect(style['--dwm-line']).toBe('#0ea5e9');
  });

  it('takes dots and lineColor, and the className themes the dots', () => {
    const { svg, style } = render({
      dots: [{ start: { lat: 51.5, lng: -0.1 }, end: { lat: 40.7, lng: -74 } }],
      lineColor: 'red',
      className: 'text-neutral-300 dark:text-neutral-700',
      title: 'London to New York',
    });
    expect(
      svg.match(/<g data-arc=""[^>]*>(.*?)<\/g>/)?.[1].match(/<path /g),
    ).toHaveLength(1);
    expect(svg).toContain(
      'class="dwm-world-map text-neutral-300 dark:text-neutral-700"',
    );
    expect(svg).toContain('aria-label="London to New York"');
    expect(style['--dwm-line']).toBe('red');
  });

  it('puts one pin on a place that several dots share', () => {
    const { svg } = render();
    // 8 different places in the 6 default dots.
    expect(svg.match(/data-index=/g)).toHaveLength(8);
  });
});
