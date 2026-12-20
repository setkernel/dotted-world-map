// `dotted-world-map/webgl`: `createGlobe` takes cobe 2.1.0's options and
// returns `{ update, destroy }`, draws with WebGL, and draws the SVG globe
// into the same place when there is no WebGL (setkernel/dotted-world-map#182).
//
// Node has no DOM and no WebGL, so these tests give `createGlobe` a small
// fake DOM and a WebGL context that records each call. The shaders are run by
// a browser, not here: the PR of #182 has screenshots of cobe's README example
// in headless Chromium, with cobe and with this entry.
//
// fixtures/cobe-readme.js.txt is the Quick Start of cobe 2.1.0's README, as
// published, importing `createGlobe` from "cobe"; the test changes that import
// and nothing else and runs it.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import createGlobeDefault, {
  createGlobe,
  getGlobeSVG,
  type COBEOptions,
} from '../src/webgl/index.js';
import {
  arcMiddle,
  arcPoints,
  getDots,
  getView,
  halo,
  initialSettings,
  RADIUS,
  toVector,
  type Settings,
} from '../src/webgl/scene.js';

// A DOM element with what the globe uses.
class FakeElement {
  tagName: string;
  style: Record<string, string> = { cssText: '', display: '' };
  attributes = new Map<string, string>();
  children: FakeElement[] = [];
  parentElement: FakeElement | null = null;
  innerHTML = '';
  textContent = '';
  clientWidth = 0;
  clientHeight = 0;
  listeners = new Map<string, Set<() => void>>();
  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  append(...nodes: FakeElement[]) {
    for (const node of nodes) {
      node.remove();
      node.parentElement = this;
      this.children.push(node);
    }
  }
  insertBefore(node: FakeElement, before: FakeElement) {
    node.remove();
    node.parentElement = this;
    this.children.splice(this.children.indexOf(before), 0, node);
  }
  remove() {
    const parent = this.parentElement;
    if (parent) parent.children.splice(parent.children.indexOf(this), 1);
    this.parentElement = null;
  }
  addEventListener(type: string, listener: () => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: () => void) {
    this.listeners.get(type)?.delete(listener);
  }
  dispatch(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

type Call = [string, unknown[]];
interface MockOptions {
  link?: boolean;
  shaders?: boolean;
  lost?: boolean;
}
// A WebGL context that records each call. A location or an object it makes
// is `{ name }`, the name of the uniform or attribute, or of the call.
const mockGL = (canvas: FakeCanvas, options: MockOptions = {}) => {
  const calls: Call[] = [];
  const constants = new Map(
    [
      'VERTEX_SHADER',
      'FRAGMENT_SHADER',
      'LINK_STATUS',
      'ARRAY_BUFFER',
      'STATIC_DRAW',
      'DYNAMIC_DRAW',
      'FLOAT',
      'COLOR_BUFFER_BIT',
      'BLEND',
      'SRC_ALPHA',
      'ONE_MINUS_SRC_ALPHA',
      'ONE',
      'TRIANGLES',
      'POINTS',
    ].map((name, i) => [name, i + 1]),
  );
  const gl = new Proxy(
    {},
    {
      get: (_, key) => {
        if (typeof key !== 'string') return undefined;
        if (key === 'canvas') return canvas;
        if (constants.has(key)) return constants.get(key);
        if (key === 'getProgramParameter') return () => options.link ?? true;
        if (key === 'isContextLost') return () => options.lost ?? false;
        if (key === 'createShader' && options.shaders === false) {
          return () => null;
        }
        return (...args: unknown[]) => {
          calls.push([key, args]);
          if (/^(create|get)/.test(key)) {
            return { name: typeof args[1] === 'string' ? args[1] : key };
          }
          return undefined;
        };
      },
    },
  );
  const named = (call: string) => calls.filter(([name]) => name === call);
  return {
    gl,
    calls,
    named,
    // The last value set for each uniform.
    uniforms: () =>
      Object.fromEntries(
        calls
          .filter(([name]) => name.startsWith('uniform'))
          .map(([, [at, value]]) => [(at as { name: string }).name, value]),
      ),
    draws: () => named('drawArrays').map(([, args]) => args),
  };
};

class FakeCanvas extends FakeElement {
  width = 300;
  height = 150;
  contexts: string[] = [];
  attributes_: WebGLContextAttributes | undefined;
  gl: ReturnType<typeof mockGL> | undefined;
  constructor(public webgl: MockOptions | 'none' | 'throws' | 'webgl1' = {}) {
    super('canvas');
  }
  getContext(type: string, attributes: WebGLContextAttributes) {
    this.contexts.push(type);
    this.attributes_ = attributes;
    if (this.webgl === 'throws') throw new Error('no GPU');
    if (this.webgl === 'none') return null;
    if (this.webgl === 'webgl1' && type === 'webgl2') return null;
    this.gl ??= mockGL(this, this.webgl === 'webgl1' ? {} : this.webgl);
    return this.gl.gl;
  }
}

let head: FakeElement;
let body: FakeElement;
let frames: Map<number, () => void>;
const runFrame = () => {
  const queued = [...frames.values()];
  frames.clear();
  for (const callback of queued) callback();
};
beforeEach(() => {
  head = new FakeElement('head');
  body = new FakeElement('body');
  frames = new Map();
  let next = 0;
  vi.stubGlobal('document', {
    head,
    body,
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_: string, tag: string) => new FakeElement(tag),
  });
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
    frames.set((next += 1), callback);
    return next;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => vi.unstubAllGlobals());

const mount = (webgl?: ConstructorParameters<typeof FakeCanvas>[0]) => {
  const canvas = new FakeCanvas(webgl);
  body.append(canvas);
  return canvas;
};
const globeOf = (canvas: FakeCanvas, options?: COBEOptions) =>
  createGlobe(canvas as unknown as HTMLCanvasElement, options);
const settingsOf = (options: COBEOptions = {}): Settings =>
  initialSettings(options, options.width ?? 600, options.height ?? 600);

describe('the scene', () => {
  it('turns a place into cobe’s axes: longitude -90 faces the viewer at phi 0', () => {
    const view = getView(settingsOf());
    const front = view.project(
      toVector([0, -90]).map((v) => v * RADIUS) as never,
    );
    expect(front.x).toBeCloseTo(0);
    expect(front.y).toBeCloseTo(0);
    expect(front).toMatchObject({ visible: true, facing: 1 });
    // East is to the right, north is up, and the far side is hidden.
    const east = view.project(toVector([0, 0]).map((v) => v * RADIUS) as never);
    expect(east.x).toBeCloseTo(RADIUS);
    const north = view.project(
      toVector([90, 0]).map((v) => v * RADIUS) as never,
    );
    expect(north.y).toBeCloseTo(RADIUS);
    const back = view.project(toVector([10, 90]).map((v) => v * 0.79) as never);
    expect(back.visible).toBe(false);
  });

  it('turns with phi, tilts with theta and moves with offset and scale', () => {
    const at = (options: COBEOptions, place: [number, number]) =>
      getView(settingsOf(options)).project(
        toVector(place).map((v) => v * RADIUS) as never,
      );
    // phi = π/2 brings longitude -180 to the front.
    expect(at({ phi: Math.PI / 2 }, [0, 180]).x).toBeCloseTo(0);
    // theta = π/2 brings the north pole to the middle.
    expect(at({ theta: Math.PI / 2 }, [90, 0]).y).toBeCloseTo(0);
    const moved = at({ offset: [60, 30], scale: 2, width: 600 }, [0, -90]);
    expect(moved.x).toBeCloseTo(0.2);
    expect(moved.y).toBeCloseTo(-0.1);
  });

  it('unrolls into a map that fits the canvas with flatten: 1', () => {
    const view = getView(settingsOf({ flatten: 1, width: 800, height: 400 }));
    const edge = view.project(
      toVector([0, 89.999]).map((v) => v * RADIUS) as never,
    );
    // The longitude opposite the front reaches the side of a 2:1 canvas.
    expect(edge.x).toBeCloseTo(1, 3);
    expect(edge.visible).toBe(true);
    const pole = view.project(
      toVector([90, -90]).map((v) => v * RADIUS) as never,
    );
    expect(pole.y).toBeCloseTo(1);
    expect(pole.facing).toBe(1);
    // A blend halfway still hides the far side; tilt goes as it flattens.
    expect(
      getView(settingsOf({ flatten: 0.4 })).project([0, 0, -RADIUS]).visible,
    ).toBe(false);
  });

  it('fills in cobe’s defaults, where cobe reads 0 as its default too', () => {
    const settings = settingsOf({
      mapSamples: 0,
      scale: 0,
      dark: 0,
      phi: undefined,
    });
    expect(settings).toMatchObject({
      mapSamples: 10000,
      scale: 1,
      dark: 0,
      phi: 0,
      baseColor: [1, 1, 1],
      markerColor: [1, 0.5, 0],
      arcColor: [0.3, 0.6, 1],
      markerElevation: 0.05,
      arcHeight: 0.2,
    });
  });

  it('puts the dots on land: about 29% of the lattice, none in the Pacific', () => {
    const dots = getDots(10000);
    expect(getDots(10000)).toBe(dots);
    expect(dots.positions.length).toBe(30000);
    expect(dots.land / 10000).toBeGreaterThan(0.25);
    expect(dots.land / 10000).toBeLessThan(0.33);
    const near = (place: [number, number], degrees: number, land: boolean) => {
      const [x, y, z] = toVector(place);
      const cos = Math.cos((degrees * Math.PI) / 180);
      const from = land ? 0 : dots.land;
      const to = land ? dots.land : 10000;
      let count = 0;
      for (let i = from; i < to; i += 1) {
        const p = dots.positions.subarray(3 * i, 3 * i + 3);
        if (p[0] * x + p[1] * y + p[2] * z > cos) count += 1;
      }
      return count;
    };
    expect(near([5, -140], 10, true)).toBe(0);
    expect(near([5, -140], 10, false)).toBeGreaterThan(10);
    expect(near([46.5, 2.5], 3, true)).toBeGreaterThan(3);
    expect(getDots(0).positions.length).toBe(3);
  });

  it('draws arcs as cobe does: raised by arcHeight, cut by progress', () => {
    const settings = settingsOf({ arcHeight: 0.3, markerElevation: 0.02 });
    const arc = { from: [0, 0], to: [0, 90] } as const;
    const points = arcPoints(settings, { ...arc } as never);
    expect(points).toHaveLength(33);
    expect(Math.hypot(...points[0])).toBeCloseTo(0.82);
    const middle = arcMiddle(settings, { ...arc } as never)!;
    // The middle is a quarter of each end and half the raised control point.
    expect(Math.hypot(...middle)).toBeCloseTo(
      0.25 * 0.82 * Math.SQRT2 + 0.5 * 1.12,
    );
    expect(
      arcPoints(settings, { ...arc, progress: 0.5 } as never).at(-1),
    ).toEqual(middle);
    expect(
      arcPoints(settings, { ...arc, progress: [0.5, 1] } as never)[0],
    ).toEqual(middle);
    expect(arcPoints(settings, { from: [0, 0], to: [0, 180] })).toEqual([]);
  });

  it('lights the glow outside the globe only, fading out as it flattens', () => {
    expect(halo(0.9, 0)).toBe(0);
    expect(halo(1.01, 0)).toBeGreaterThan(0.5);
    expect(halo(1.3, 0)).toBe(0);
    expect(halo(1.01, 1)).toBeLessThan(0.01);
  });
});

describe('the SVG globe', () => {
  it('draws the dots, the markers and the arcs in front', () => {
    const svg = getGlobeSVG({
      width: 400,
      height: 400,
      markers: [
        { location: [40.71, -74.01], size: 0.1, color: [1, 0, 0] },
        { location: [35.68, 139.69], size: 0.1 },
      ],
      arcs: [{ from: [37.76, -122.44], to: [40.71, -74.01] }],
    });
    expect(svg).toMatch(
      /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 400 400" width="400" height="400"/,
    );
    // New York is in front; Tokyo, behind, is not drawn.
    expect(svg.match(/<circle [^>]*fill="rgb\(255,0,0\)"/g)).toHaveLength(1);
    expect(svg).not.toContain('fill="rgb(255,128,0)"');
    expect(svg).toMatch(
      /<path fill="none" stroke="rgb\(77,153,255\)"[^>]*d="M[\d.]+ [\d.]+(L[\d.]+ [\d.]+){32}"/,
    );
    const dots = svg.match(/a[\d.]+ [\d.]+ 0 1 0/g)!.length / 2;
    expect(dots).toBeGreaterThan(500);
    expect(dots).toBeLessThan(getDots(10000).land);
  });

  it('draws sea dots with mapBaseBrightness, and fades the globe as it flattens', () => {
    const count = (svg: string) =>
      svg.match(/a[\d.]+ [\d.]+ 0 1 0/g)!.length / 2;
    expect(count(getGlobeSVG({ mapBaseBrightness: 0.1 }))).toBeGreaterThan(
      2 * count(getGlobeSVG()),
    );
    expect(getGlobeSVG({ flatten: 0.5 })).toMatch(
      /fill="url\(#dwm-[a-z0-9]+-globe\)" opacity="0.5"/,
    );
    expect(getGlobeSVG({ flatten: 1 })).not.toMatch(
      /fill="url\(#dwm-[a-z0-9]+-globe\)"/,
    );
  });

  it('gives globes that differ no id in common, and equal options the same SVG', () => {
    const ids = (svg: string) =>
      [...svg.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
    const red = getGlobeSVG({ baseColor: [1, 0, 0], mapSamples: 1000 });
    const blue = getGlobeSVG({ baseColor: [0, 0, 1], mapSamples: 1000 });
    for (const svg of [red, blue]) {
      expect(ids(svg)).toHaveLength(2);
      // Each url(#…) points at an id in the same SVG.
      const urls = [...svg.matchAll(/url\(#([^)]+)\)/g)].map(([, id]) => id);
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) expect(ids(svg)).toContain(url);
    }
    expect(ids(red).filter((id) => ids(blue).includes(id))).toEqual([]);
    expect(getGlobeSVG({ baseColor: [1, 0, 0], mapSamples: 1000 })).toBe(red);
  });

  it('colours dots as cobe does: dark dots on a light globe, light on a dark one', () => {
    const colours = (svg: string) =>
      [...svg.matchAll(/<path fill="rgb\((\d+),/g)].map(([, red]) =>
        Number(red),
      );
    expect(Math.min(...colours(getGlobeSVG({ dark: 0 })))).toBeLessThan(60);
    expect(
      Math.max(
        ...colours(getGlobeSVG({ dark: 1, baseColor: [0.3, 0.3, 0.3] })),
      ),
    ).toBeGreaterThan(200);
  });

  it('writes only a positive finite number as its size', () => {
    // From JavaScript or JSON, a string would be written into the root as it
    // is, and could add an attribute such as `onload`.
    const attack = '10" onload="alert(1)';
    for (const [option, value] of [
      ['width', attack],
      ['height', attack],
      ['width', 0],
      ['height', -1],
      ['width', NaN],
      ['height', Infinity],
    ] as const) {
      expect(
        () => getGlobeSVG({ [option]: value, mapSamples: 10 } as COBEOptions),
        `${option}: ${value}`,
      ).toThrow(
        new RangeError(
          `${option} must be a positive finite number, got ${typeof value === 'number' ? value : 'string'}`,
        ),
      );
    }
    expect(
      getGlobeSVG({ width: 300, height: null, mapSamples: 10 } as never),
    ).toMatch(/^<svg [^>]* viewBox="0 0 300 600" width="300" height="600"/);
  });
});

describe('createGlobe with WebGL', () => {
  it('runs cobe’s README example with only the import changed', () => {
    const published = readFileSync(
      new URL('./fixtures/cobe-readme.js.txt', import.meta.url),
      'utf8',
    );
    const source = published.replace(
      "import createGlobe from 'cobe'",
      "import { createGlobe } from 'dotted-world-map/webgl'",
    );
    expect(source).not.toBe(published);
    const { outputText } = ts.transpileModule(`${source}\nexport { globe };`, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
      },
    });
    const canvas = mount();
    canvas.width = 1000;
    canvas.height = 1000;
    const exports: { globe?: { update: unknown; destroy: () => void } } = {};
    const require = (name: string) => {
      if (name !== 'dotted-world-map/webgl') throw new Error(`imports ${name}`);
      return { createGlobe };
    };
    new Function('require', 'exports', 'document', outputText)(
      require,
      exports,
      {
        ...document,
        getElementById: (id: string) => (id === 'cobe' ? canvas : null),
      },
    );
    const { globe } = exports;
    expect(typeof globe?.update).toBe('function');
    // devicePixelRatio 2 and width 1000, as cobe sizes the canvas.
    expect([canvas.width, canvas.height]).toEqual([2000, 2000]);
    expect(canvas.contexts).toEqual(['webgl2']);
    const gl = canvas.gl!;
    expect(gl.uniforms().phi).toBe(0);
    // onRender turns the globe on each frame.
    runFrame();
    runFrame();
    expect(gl.uniforms().phi).toBeCloseTo(0.01);
    // One quad, the land dots, then the arc and the two markers.
    const [quad, dots, shapes] = gl.draws().slice(-3);
    expect(quad).toEqual([13, 0, 6]);
    expect(dots).toEqual([14, 0, getDots(16000).land]);
    expect(shapes[0]).toBe(13);
    globe!.destroy();
    expect(frames.size).toBe(0);
    expect(gl.named('deleteProgram')).toHaveLength(3);
  });

  it('asks for a fast context, and takes the attributes given', () => {
    const canvas = mount();
    globeOf(canvas);
    expect(canvas.attributes_).toMatchObject({
      failIfMajorPerformanceCaveat: true,
      alpha: true,
    });
    const other = mount();
    globeOf(other, {
      context: { failIfMajorPerformanceCaveat: false, alpha: false },
    });
    expect(other.attributes_).toMatchObject({
      failIfMajorPerformanceCaveat: false,
      alpha: false,
    });
  });

  it('wraps the canvas as cobe does, and falls back to WebGL 1', () => {
    const canvas = mount('webgl1');
    expect(createGlobeDefault).toBe(createGlobe);
    globeOf(canvas, { width: 200, height: 100 });
    expect(canvas.contexts).toEqual(['webgl2', 'webgl']);
    const wrapper = canvas.parentElement!;
    expect(wrapper.tagName).toBe('DIV');
    expect(wrapper.style.cssText).toBe(
      'position:relative;width:100%;height:100%',
    );
    expect(wrapper.parentElement).toBe(body);
    expect([canvas.width, canvas.height]).toEqual([200, 100]);
    expect(canvas.gl!.uniforms().aspect).toEqual(2);
  });

  it('draws again on update, with only the options given', () => {
    const canvas = mount();
    const globe = globeOf(canvas, {
      width: 100,
      height: 100,
      phi: 1,
      dark: 1,
      mapSamples: 2000,
    });
    const gl = canvas.gl!;
    const before = gl.draws().length;
    globe.update({
      theta: 0.5,
      width: 300,
      devicePixelRatio: 2,
      mapBaseBrightness: 0.2,
      phi: undefined,
    });
    expect(gl.uniforms()).toMatchObject({ phi: 1, theta: 0.5, dark: 1 });
    expect([canvas.width, canvas.height]).toEqual([600, 200]);
    const lattice = getDots(2000);
    // The sea dots are drawn too, after the land's.
    expect(gl.draws().slice(before)).toContainEqual([
      14,
      lattice.land,
      2000 - lattice.land,
    ]);
    // The lattice is uploaded again only when mapSamples changes.
    const uploads = () =>
      gl
        .named('bufferData')
        .filter(([, [, data]]) => (data as Float32Array).length > 12).length;
    expect(uploads()).toBe(1);
    globe.update({ phi: 2 });
    expect(uploads()).toBe(1);
    globe.update({ mapSamples: 3000 });
    expect(uploads()).toBe(2);
  });

  it('builds markers and arcs from triangles, and skips those behind the globe', () => {
    const canvas = mount();
    const globe = globeOf(canvas, {
      width: 100,
      height: 100,
      markers: [{ location: [0, -90], size: 0.1 }],
      arcs: [{ from: [0, -100], to: [0, -80], color: [1, 0, 0] }],
    });
    const gl = canvas.gl!;
    const shapes = () =>
      gl
        .named('bufferData')
        .filter(([, [, , usage]]) => usage === 6)
        .at(-1)![1][1] as Float32Array;
    // 32 segments of 2 triangles, then 2 triangles: 7 numbers a vertex.
    expect(shapes().length).toBe((32 * 6 + 6) * 7);
    globe.update({ markers: [{ location: [0, 90], size: 0.1 }], arcs: [] });
    expect(gl.draws().at(-1)![0]).toBe(14);
  });

  it('stops drawing after destroy', () => {
    const canvas = mount();
    const globe = globeOf(canvas, { onRender: (state) => (state.phi = 1) });
    const gl = canvas.gl!;
    globe.destroy();
    const draws = gl.draws().length;
    globe.update({ phi: 2 });
    globe.destroy();
    runFrame();
    expect(gl.draws().length).toBe(draws);
    expect(gl.named('deleteBuffer')).toHaveLength(3);
  });

  it('stops the frames when onRender calls destroy', () => {
    const canvas = mount();
    let calls = 0;
    const globe = globeOf(canvas, {
      onRender: (state) => {
        calls += 1;
        state.phi = 1;
        globe.destroy();
      },
    });
    const gl = canvas.gl!;
    const draws = gl.draws().length;
    runFrame();
    expect(calls).toBe(1);
    expect(frames.size).toBe(0);
    expect(gl.draws().length).toBe(draws);
    runFrame();
    expect(calls).toBe(1);
  });

  it('queues the next frame, then throws, when onRender sets a refused option', () => {
    const canvas = mount();
    let phi = 0;
    globeOf(canvas, {
      onRender: (state) => {
        phi += 1;
        state.phi = phi;
        if (phi === 2) state.opacity = 2;
      },
    });
    const gl = canvas.gl!;
    runFrame();
    expect(gl.uniforms().phi).toBe(1);
    expect(runFrame).toThrow(
      new RangeError('opacity must be between 0 and 1, got 2'),
    );
    // The refused frame sets none of its options and draws nothing new.
    expect(gl.uniforms().phi).toBe(1);
    expect(frames.size).toBe(1);
    runFrame();
    expect(gl.uniforms().phi).toBe(3);
  });

  it('runs onRender only where there are animation frames', () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    const onRender = vi.fn();
    globeOf(mount(), { onRender });
    expect(onRender).not.toHaveBeenCalled();
  });
});

describe('createGlobe without WebGL', () => {
  const svgOf = (canvas: FakeElement) =>
    canvas.parentElement!.children.find((child) => child.tagName === 'SVG');

  it('draws the SVG globe in place of the canvas, and does not throw', () => {
    const canvas = mount('none');
    canvas.setAttribute('class', 'globe');
    canvas.setAttribute('style', 'width: 500px; height: 500px;');
    canvas.style.display = 'block';
    const globe = globeOf(canvas, {
      width: 500,
      height: 500,
      markers: [{ location: [0, -90], size: 0.1 }],
    });
    const svg = svgOf(canvas)!;
    expect(canvas.style.display).toBe('none');
    expect(svg.getAttribute('class')).toBe('globe');
    expect(svg.getAttribute('style')).toBe('width: 500px; height: 500px;');
    expect(svg.getAttribute('viewBox')).toBe('0 0 500 500');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.innerHTML).toContain(
      '<circle cx="250" cy="250" r="12.5" fill="rgb(255,128,0)"/>',
    );
    expect(svg.innerHTML).toMatch(/<radialGradient id="dwm-globe-\d+-globe">/);
    globe.update({ markers: [], width: 300 });
    expect(svg.innerHTML).not.toContain('fill="rgb(255,128,0)"');
    expect(svg.getAttribute('width')).toBe('300');
    globe.destroy();
    expect(svgOf(canvas)).toBeUndefined();
    expect(canvas.style.display).toBe('block');
  });

  it('draws the SVG globe when getContext throws or the shaders do not build', () => {
    for (const webgl of [
      'throws',
      { link: false },
      { shaders: false },
      { lost: true },
    ] as const) {
      const canvas = mount(webgl);
      globeOf(canvas);
      expect(svgOf(canvas)?.innerHTML, JSON.stringify(webgl)).toContain(
        '<path fill=',
      );
    }
  });

  it('switches to the SVG globe when the context is lost', () => {
    const canvas = mount();
    const globe = globeOf(canvas, { width: 100, height: 100 });
    expect(svgOf(canvas)).toBeUndefined();
    canvas.dispatch('webglcontextlost');
    expect(svgOf(canvas)!.innerHTML).toContain('<circle');
    expect(canvas.gl!.named('deleteProgram')).toHaveLength(3);
    globe.destroy();
    expect(canvas.listeners.get('webglcontextlost')!.size).toBe(0);
  });

  it('draws into an element that is not a canvas, at its size', () => {
    const element = new FakeElement('div');
    element.clientWidth = 320;
    element.clientHeight = 240;
    createGlobe(element as unknown as HTMLElement);
    expect(element.children.map((child) => child.tagName)).toEqual(['SVG']);
    expect(element.children[0].getAttribute('viewBox')).toBe('0 0 320 240');
    const empty = new FakeElement('div');
    createGlobe(empty as unknown as HTMLElement);
    expect(empty.children[0].getAttribute('viewBox')).toBe('0 0 600 600');
  });
});

describe('CSS anchors of markers and arcs with an id', () => {
  it('places a div for each and says which are in front', () => {
    const canvas = mount('none');
    const globe = globeOf(canvas, {
      width: 100,
      height: 100,
      markers: [
        { location: [0, -90], size: 0.05, id: 'front' },
        { location: [0, 90], size: 0.05, id: 'back' },
        { location: [10, 10], size: 0.05 },
      ],
      arcs: [
        { from: [0, -100], to: [0, -80], id: 'drawn' },
        { from: [0, -100], to: [0, -80], id: 'half', progress: 0.4 },
        { from: [0, 0], to: [0, 180], id: 'opposite' },
      ],
    });
    const wrapper = canvas.parentElement!;
    const anchors = wrapper.children.filter((child) =>
      child.style.cssText.includes('anchor-name'),
    );
    expect(
      anchors.map((div) => div.style.cssText.match(/anchor-name:(.+)$/)![1]),
    ).toEqual([
      '--cobe-front',
      '--cobe-back',
      '--cobe-arc-drawn',
      '--cobe-arc-half',
      '--cobe-arc-opposite',
    ]);
    expect(anchors[0].style).toMatchObject({ left: '50%', top: '50%' });
    const style = head.children[0];
    expect(style.textContent).toBe(
      ':root{--cobe-visible-front:1;--cobe-visible-arc-drawn:1;}',
    );
    globe.update({ markers: [], arcs: [] });
    expect(
      wrapper.children.filter((child) =>
        child.style.cssText.includes('anchor-name'),
      ),
    ).toEqual([]);
    expect(style.textContent).toBe(':root{}');
    globe.destroy();
    expect(head.children).toEqual([]);
  });

  it('escapes an id, so that it names the anchor and adds no CSS rule', () => {
    // An id from a page's data, such as a place's name, could otherwise
    // close `:root{` and add a rule for the whole page.
    const canvas = mount('none');
    globeOf(canvas, {
      width: 100,
      height: 100,
      markers: [
        { location: [0, -90], size: 0.05, id: 'x;}body{display:none}' },
        { location: [0, -90], size: 0.05, id: 'Zürich_2-a' },
      ],
      arcs: [{ from: [0, -100], to: [0, -80], id: 'a b' }],
    });
    const names = canvas
      .parentElement!.children.filter((child) =>
        child.style.cssText.includes('anchor-name'),
      )
      .map((div) => div.style.cssText.split('anchor-name:')[1]);
    expect(names).toEqual([
      '--cobe-x\\3b \\7d body\\7b display\\3a none\\7d ',
      '--cobe-Zürich_2-a',
      '--cobe-arc-a\\20 b',
    ]);
    expect(head.children[0].textContent).toBe(
      ':root{--cobe-visible-x\\3b \\7d body\\7b display\\3a none\\7d :1;--cobe-visible-Zürich_2-a:1;--cobe-visible-arc-a\\20 b:1;}',
    );
  });

  it('keeps the anchors and the <style> of each globe its own, with ids unique on the page', () => {
    // The anchors and `--cobe-visible-…` are names for the whole page, as
    // cobe's are, so an id names one marker or arc of one globe.
    const anchorsOf = (canvas: FakeCanvas) =>
      canvas
        .parentElement!.children.filter((child) =>
          child.style.cssText.includes('anchor-name'),
        )
        .map((div) => div.style.cssText.split('anchor-name:')[1]);
    const first = mount('none');
    const second = mount('none');
    const one = globeOf(first, {
      width: 100,
      height: 100,
      markers: [{ location: [0, -90], size: 0.05, id: 'one' }],
    });
    globeOf(second, {
      width: 100,
      height: 100,
      markers: [{ location: [0, 90], size: 0.05, id: 'two' }],
      phi: Math.PI,
    });
    expect(anchorsOf(first)).toEqual(['--cobe-one']);
    expect(anchorsOf(second)).toEqual(['--cobe-two']);
    expect(head.children.map((style) => style.textContent)).toEqual([
      ':root{--cobe-visible-one:1;}',
      ':root{--cobe-visible-two:1;}',
    ]);
    // Moving one globe, or taking it off the page, leaves the other's.
    one.update({ phi: Math.PI });
    expect(head.children.map((style) => style.textContent)).toEqual([
      ':root{}',
      ':root{--cobe-visible-two:1;}',
    ]);
    one.destroy();
    expect(anchorsOf(second)).toEqual(['--cobe-two']);
    expect(head.children.map((style) => style.textContent)).toEqual([
      ':root{--cobe-visible-two:1;}',
    ]);
  });
});

// setkernel/dotted-world-map#200: a component that mounts, unmounts and
// mounts again (React StrictMode runs effects twice) leaves the page as it was.
describe('destroy', () => {
  // The page as a tree of tag names, with each canvas's display.
  const tree = (node: FakeElement): unknown => [
    node.tagName,
    node.style.display,
    node.children.map(tree),
  ];

  it.each([
    ['with WebGL', {}],
    ['without WebGL', 'none'],
  ] as const)(
    'puts the canvas back in its place, %s, mounted three times',
    (_name, webgl) => {
      const before = new FakeElement('p');
      const after = new FakeElement('p');
      const canvas = new FakeCanvas(webgl);
      canvas.style.display = 'block';
      body.append(before, canvas, after);
      const page = [tree(head), tree(body)];
      for (let mounts = 0; mounts < 3; mounts += 1) {
        const globe = globeOf(canvas, {
          width: 100,
          height: 100,
          markers: [{ location: [0, -90], size: 0.05, id: 'here' }],
        });
        // One wrapper, never a wrapper in a wrapper.
        expect(canvas.parentElement!.tagName).toBe('DIV');
        expect(canvas.parentElement!.parentElement).toBe(body);
        expect(body.children).toHaveLength(3);
        globe.destroy();
        expect([tree(head), tree(body)]).toEqual(page);
        expect(body.children[1]).toBe(canvas);
        expect(canvas.parentElement).toBe(body);
      }
    },
  );

  it('leaves a canvas that was not on the page off it', () => {
    const canvas = new FakeCanvas();
    globeOf(canvas).destroy();
    expect(canvas.parentElement).toBeNull();
  });

  it('leaves an element that is not a canvas as it was', () => {
    const element = new FakeElement('div');
    body.append(element);
    createGlobe(element as unknown as HTMLElement).destroy();
    expect(element.children).toEqual([]);
    expect(element.parentElement).toBe(body);
  });
});

// setkernel/dotted-world-map#200: each option is checked when it is given,
// by createGlobe, update and getGlobeSVG, with an error that names it.
describe('the options', () => {
  const CASES: [string, Record<string, unknown>, typeof Error, string][] = [
    // Numbers.
    ['phi', { phi: '1' }, TypeError, 'phi must be a finite number, got "1"'],
    ['theta', { theta: NaN }, TypeError, 'theta must be a finite number, got NaN'],
    ['mapSamples', { mapSamples: -1 }, RangeError, 'mapSamples must be 0 or more, got -1'],
    ['diffuse', { diffuse: -0.5 }, RangeError, 'diffuse must be 0 or more, got -0.5'],
    ['opacity', { opacity: 2 }, RangeError, 'opacity must be between 0 and 1, got 2'],
    ['scale', { scale: [1] }, TypeError, 'scale must be a finite number, got an array'],
    ['width', { width: -1 }, RangeError, 'width must be a positive finite number, got -1'],
    ['height', { height: '9' }, RangeError, 'height must be a positive finite number, got string'],
    // Colours and pairs.
    ['baseColor', { baseColor: '#fff' }, TypeError, 'baseColor must be an array of 3 numbers, [red, green, blue], got "#fff"'],
    ['glowColor', { glowColor: [1, 1] }, TypeError, 'glowColor must be an array of 3 numbers'],
    ['markerColor', { markerColor: [1, '0', 0] }, TypeError, 'markerColor[1] must be a finite number, got "0"'],
    ['offset', { offset: [0, Infinity] }, TypeError, 'offset[1] must be a finite number, got Infinity'],
    // Markers.
    ['markers', { markers: 'x' }, TypeError, 'markers must be an array, got "x"'],
    ['a marker', { markers: [null] }, TypeError, 'markers[0] must be an object, got null'],
    ['a marker with no location', { markers: [{ size: 0.1 }] }, TypeError, 'markers[0].location must be an array of 2 numbers, [latitude, longitude], got undefined'],
    ['a latitude', { markers: [{ location: [91, 0], size: 0.1 }] }, RangeError, 'markers[0].location[0] must be between -90 and 90, got 91'],
    ['a marker size', { markers: [{ location: [0, 0], size: -1 }] }, RangeError, 'markers[0].size must be 0 or more, got -1'],
    ['a marker colour', { markers: [{ location: [0, 0], size: 0.1 }, { location: [0, 0], size: 0.1, color: ['a', 0, 0] }] }, TypeError, 'markers[1].color[0] must be a finite number, got "a"'],
    ['a marker id', { markers: [{ location: [0, 0], size: 0.1, id: 7 }] }, TypeError, 'markers[0].id must be a string, got 7'],
    // Arcs.
    ['arcs', { arcs: {} }, TypeError, 'arcs must be an array, got object'],
    ['an arc end', { arcs: [{ from: [0, 0], to: [0, 'x'] }] }, TypeError, 'arcs[0].to[1] must be a finite number, got "x"'],
    ['an arc progress', { arcs: [{ from: [0, 0], to: [0, 1], progress: [0, 1, 2] }] }, TypeError, 'arcs[0].progress must be a number or an array of 2 numbers, [start, end], got an array'],
    ['an arc colour', { arcs: [{ from: [0, 0], to: [0, 1], color: 'red' }] }, TypeError, 'arcs[0].color must be an array of 3 numbers'],
    ['arcColor', { arcColor: null, arcWidth: -2 }, RangeError, 'arcWidth must be 0 or more, got -2'],
  ];

  it.each(CASES)(
    'names %s in a createGlobe error, and leaves the page as it was',
    (_name, options, Kind, message) => {
      const canvas = mount();
      const page = body.children.slice();
      expect(() => globeOf(canvas, options as COBEOptions)).toThrow(Kind);
      expect(() => globeOf(canvas, options as COBEOptions)).toThrow(message);
      expect(body.children).toEqual(page);
      expect(head.children).toEqual([]);
    },
  );

  it.each(CASES)(
    'names %s in an update error, and sets no option',
    (_name, options, Kind, message) => {
      const canvas = mount('none');
      const globe = globeOf(canvas, { width: 100, height: 100 });
      const svg = canvas.parentElement!.children[1];
      const drawn = svg.innerHTML;
      const update = () =>
        globe.update({ phi: 1, ...options } as Partial<COBEOptions>);
      expect(update).toThrow(Kind);
      expect(update).toThrow(message);
      // `phi: 1` was valid, and is not set either.
      globe.update({});
      expect(svg.innerHTML).toBe(drawn);
    },
  );

  it.each(CASES)(
    'names %s in a getGlobeSVG error',
    (_name, options, Kind, message) => {
      const draw = () =>
        getGlobeSVG({ mapSamples: 10, ...options } as COBEOptions);
      expect(draw).toThrow(Kind);
      expect(draw).toThrow(message);
    },
  );

  it('checks context and onRender, which createGlobe alone takes', () => {
    expect(() =>
      globeOf(mount(), { context: 'webgl2' } as unknown as COBEOptions),
    ).toThrow(new TypeError('context must be an object, got string'));
    expect(() =>
      globeOf(mount(), { onRender: true } as unknown as COBEOptions),
    ).toThrow(new TypeError('onRender must be a function, got boolean'));
    expect(() => globeOf(mount(), null as unknown as COBEOptions)).toThrow(
      new TypeError('options must be an object, got null'),
    );
  });

  it('takes what cobe takes: null for an option not given, a [start, end] progress, 0 for a default', () => {
    expect(
      getGlobeSVG({
        mapSamples: 0,
        devicePixelRatio: 0,
        phi: null,
        markers: [{ location: [-90, 540], size: 0, color: [2, -1, 0], id: '' }],
        arcs: [
          { from: [0, 0], to: [10, 10], progress: [0.2, 0.8] },
          { from: [0, 0], to: [10, 10], progress: 0.5, id: 'a' },
        ],
        opacity: 0,
      } as unknown as COBEOptions),
    ).toMatch(/^<svg /);
  });
});
