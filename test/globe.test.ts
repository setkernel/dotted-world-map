// `dotted-world-map/globe`: the hemisphere that faces a place, as an SVG
// string, with pins, great-circle arcs, country colours, an outline and the
// limb, and `spin`, which draws it again on each frame (setkernel/
// dotted-world-map#181).
import { afterEach, describe, expect, it, vi } from 'vitest';
import DefaultGlobe, {
  clearGlobeCache,
  DottedGlobe,
  spin,
} from '../src/globe/index.js';
import type { SpinTarget } from '../src/globe/index.js';

const RADIANS = Math.PI / 180;

// The globe used by most tests: a radius of 30 units, its centre at 30, 30.
const globe = new DottedGlobe({ height: 60 });
const R = 30;

type XY = [number, number];

// Every dot of an SVG: each is `M x y h0` in a path of its country.
const dotsOf = (svg: string): XY[] =>
  [...svg.matchAll(/M([\d.]+) ([\d.]+)h0/g)].map(([, x, y]) => [+x, +y]);

// The markup of a country's group, or undefined when it has none.
const groupOf = (svg: string, country: string) =>
  svg.match(new RegExp(`<g data-country="${country}"[^>]*>(.*?)</g>`))?.[0];

// The paths of the dots, each with its stroke width, opacity and dots.
const pathsOf = (svg: string) =>
  [
    ...svg.matchAll(
      /<path d="((?:M[\d.]+ [\d.]+h0)+)" stroke-width="([\d.]+)"(?: opacity="([\d.]+)")?\/>/g,
    ),
  ].map(([, d, width, opacity]) => ({
    dots: dotsOf(d),
    width: +width,
    opacity: opacity === undefined ? 1 : +opacity,
  }));

const pinsOf = (svg: string) =>
  [
    ...(
      svg.match(/<g data-pin="[^"]*" fill="[^"]*">(.*?)<\/g>/)?.[1] ?? ''
    ).matchAll(/<circle cx="([\d.-]+)" cy="([\d.-]+)" r="([\d.]+)"([^/]*)\/>/g),
  ].map(([, cx, cy, r, rest]) => ({ cx: +cx, cy: +cy, r: +r, rest }));

// The points of each arc path, from its `M` and `L` commands.
const arcsOf = (svg: string): XY[][] =>
  [
    ...(svg.match(/<g data-arc="[^"]*"[^>]*>(.*?)<\/g>/)?.[1] ?? '').matchAll(
      /<path d="([^"]*)"/g,
    ),
  ].map(([, d]) =>
    [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map(([, x, y]) => [+x, +y]),
  );

const fromCentre = ([x, y]: XY) => Math.hypot(x - R, y - R);

// A place's position on the disc of a view, worked out on its own here: the
// orthographic projection, north up.
const project = (
  { lat, lng }: { lat: number; lng: number },
  center: { lat: number; lng: number },
): XY => {
  const [φ, λ, φ0, λ0] = [lat, lng, center.lat, center.lng].map(
    (degrees) => degrees * RADIANS,
  );
  return [
    R + R * Math.cos(φ) * Math.sin(λ - λ0),
    R -
      R *
        (Math.cos(φ0) * Math.sin(φ) -
          Math.sin(φ0) * Math.cos(φ) * Math.cos(λ - λ0)),
  ];
};

describe('DottedGlobe', () => {
  it('is the default export, and refuses a height that is not a positive finite number', () => {
    expect(DefaultGlobe).toBe(DottedGlobe);
    for (const [height, got] of [
      [0, 0],
      [-1, -1],
      [NaN, NaN],
      [Infinity, Infinity],
      ['60', 'string'],
      [undefined, 'undefined'],
    ]) {
      expect(() => new DottedGlobe({ height } as any)).toThrow(
        new RangeError(`height must be a positive finite number, got ${got}`),
      );
    }
    expect(() => new (DottedGlobe as any)()).toThrow(RangeError);
    expect(() => new DottedGlobe({ height: 1000 })).toThrow(
      /^A globe of height 1000 has \d+ places for a dot, above the limit of 1000000: lower height$/,
    );
  });

  it('writes the viewBox, the hooks and no dot outside the disc', () => {
    const svg = globe.getSVG();
    expect(svg).toMatch(
      /^<svg viewBox="-0.5 -0.5 61 61" xmlns="http:\/\/www.w3.org\/2000\/svg" aria-hidden="true">/,
    );
    expect(svg).toContain('<g stroke="currentColor" stroke-linecap="round">');
    expect(svg).toContain(
      '<g data-arc="" fill="none" stroke="currentColor" stroke-width="0.2" stroke-linecap="round" stroke-linejoin="round"></g>',
    );
    expect(svg).toMatch(/<g data-pin="" fill="currentColor"><\/g><\/svg>$/);
    const dots = dotsOf(svg);
    expect(dots.length).toBeGreaterThan(1000);
    // Each number is rounded to 2 decimals: 0.005 at most on each axis.
    for (const dot of dots) {
      expect(fromCentre(dot)).toBeLessThanOrEqual(R + 0.0071);
    }
  });

  it('draws the hemisphere that faces the centre, and its antipode the rest', () => {
    // A dot faces one view of two antipodes, or neither when it is on the
    // limb of both, which no dot is for these views: the two counts add up
    // to every dot of the sphere, whichever the pair.
    const both = (lat: number, lng: number) =>
      dotsOf(globe.getSVG({ center: { lat, lng } })).length +
      dotsOf(globe.getSVG({ center: { lat: -lat, lng: lng + 180 } })).length;
    const total = both(10, 20);
    expect(both(35, -70)).toBe(total);
    expect(both(-62, 133)).toBe(total);
    // Land is about 29% of the sphere's 13,000 places for a dot.
    expect(total).toBeGreaterThan(3000);
    expect(total).toBeLessThan(4500);
  });

  it('puts each country where it is, north up and east to the right', () => {
    // Australia, Tasmania too, is within 21° of 25° S 134° E: at the centre
    // of the view of that place.
    const svg = globe.getSVG({ center: { lat: -25, lng: 134 } });
    const australia = dotsOf(groupOf(svg, 'AUS') as string);
    expect(australia.length).toBeGreaterThan(150);
    for (const dot of australia) {
      expect(fromCentre(dot)).toBeLessThan(R * Math.sin(22 * RADIANS));
    }
    // Its antipode is in the Atlantic, west of the Sahara.
    const back = globe.getSVG({ center: { lat: 25, lng: -46 } });
    expect(groupOf(back, 'AUS')).toBeUndefined();
    expect(groupOf(back, 'MAR')).toBeDefined();
    // From 0° 0°, Argentina is to the left (west) and below (south), Russia
    // above, and Japan does not face the viewer.
    const atlantic = globe.getSVG();
    for (const [x, y] of dotsOf(groupOf(atlantic, 'ARG') as string)) {
      expect(x).toBeLessThan(R);
      expect(y).toBeGreaterThan(R);
    }
    for (const [, y] of dotsOf(groupOf(atlantic, 'RUS') as string)) {
      expect(y).toBeLessThan(R);
    }
    expect(groupOf(atlantic, 'JPN')).toBeUndefined();
  });

  it('has land at the South Pole: the ring of Antarctica is closed through it', () => {
    const svg = globe.getSVG({ center: { lat: -90, lng: 0 } });
    const nearest = Math.min(
      ...dotsOf(groupOf(svg, 'ATA') as string).map(fromCentre),
    );
    // The last row is 0.83° from the pole: 0.43 units at a radius of 30.
    expect(nearest).toBeLessThan(1);
    // The North Pole is sea.
    const north = globe.getSVG({ center: { lat: 90, lng: 0 } });
    expect(Math.min(...dotsOf(north).map(fromCentre))).toBeGreaterThan(3);
  });

  it('draws a dot smaller toward the limb by its depth, and fainter with limb.opacity', () => {
    const center = { lat: 20, lng: 10 };
    const check = (limb: { size?: number; opacity?: number }) => {
      const { size = 0.5, opacity = 1 } = limb;
      const paths = pathsOf(globe.getSVG({ center, limb }));
      expect(paths.length).toBeGreaterThan(0);
      // A number rounded to 2 decimals, against the exact one.
      const rounded = (actual: number, exact: number) =>
        expect(Math.abs(actual - exact)).toBeLessThanOrEqual(0.005 + 1e-9);
      for (const path of paths) {
        // The step of depth the path is for, from its width.
        const share = size === 1 ? 1 : (path.width / 0.6 - size) / (1 - size);
        const step = Math.round(share * 8);
        rounded(path.width, 0.6 * (size + ((1 - size) * step) / 8));
        rounded(path.opacity, opacity + ((1 - opacity) * step) / 8);
        if (size === 1) continue;
        // Each dot of the path is at a depth of that step: the cosine of its
        // angle from the centre, from its distance to it.
        for (const dot of path.dots) {
          const depth = Math.sqrt(Math.max(0, 1 - (fromCentre(dot) / R) ** 2));
          expect(Math.abs(depth * 8 - step)).toBeLessThanOrEqual(0.5 + 0.05);
        }
      }
      return paths;
    };
    const widths = check({}).map(({ width }) => width);
    expect(Math.max(...widths)).toBe(0.6);
    expect(Math.min(...widths)).toBeLessThan(0.4);
    check({ size: 0.2, opacity: 0.3 });
    // `{ size: 1 }` draws every dot alike: one path for each country.
    const alike = check({ size: 1 });
    expect(new Set(alike.map(({ width }) => width))).toEqual(new Set([0.6]));
    expect(alike.every(({ opacity }) => opacity === 1)).toBe(true);
    expect(alike.length).toBe(
      globe.getSVG({ center, limb: { size: 1 } }).match(/data-country/g)!
        .length,
    );
  });

  it('colours the countries of countryColors, and refuses a code or a colour it cannot draw', () => {
    const svg = globe.getSVG({
      center: { lat: 46, lng: 2 },
      countryColors: { FRA: ' #e11d48 ', CYN: 'teal' },
      color: '#888',
    });
    expect(svg).toContain(
      '<g data-country="FRA" stroke="currentColor" color="#e11d48">',
    );
    expect(svg).toContain('<g stroke="#888" stroke-linecap="round">');
    expect(groupOf(svg, 'DEU')).toMatch(/^<g data-country="DEU"><path/);
    expect(() =>
      globe.getSVG({ countryColors: { FRA: 'red', XXX: 'red', YYY: 'red' } }),
    ).toThrow(new Error('Invalid country codes: XXX, YYY'));
    expect(() => globe.getSVG({ countryColors: { FRA: 'url(#x)' } })).toThrow(
      new RangeError('countryColors.FRA must be a CSS colour, got "url(#x)"'),
    );
    for (const value of [null, [], 'red']) {
      expect(() => globe.getSVG({ countryColors: value as any })).toThrow(
        TypeError,
      );
    }
  });

  it('draws the outline of the sphere when asked', () => {
    expect(globe.getSVG()).not.toContain('r="30"');
    expect(globe.getSVG({ outline: true })).toContain(
      '<circle cx="30" cy="30" r="30" fill="none" stroke="currentColor" stroke-width="0.1"/>',
    );
    expect(
      globe.getSVG({ outline: { color: '#999', width: 0.25 }, color: 'red' }),
    ).toContain(
      '<circle cx="30" cy="30" r="30" fill="none" stroke="#999" stroke-width="0.25"/>',
    );
    expect(globe.getSVG({ outline: {}, color: 'red' })).toContain(
      'stroke="red" stroke-width="0.1"/>',
    );
    expect(() => globe.getSVG({ outline: 'yes' as any })).toThrow(
      new TypeError('outline must be a boolean or an object, got "yes"'),
    );
    expect(() => globe.getSVG({ outline: { width: -1 } })).toThrow(
      new RangeError('outline.width must be 0 or more, got -1'),
    );
    expect(() => globe.getSVG({ outline: { color: 'nope!' } })).toThrow(
      RangeError,
    );
  });

  it('writes the background, the name, the description and the class, escaped', () => {
    const svg = globe.getSVG({
      backgroundColor: '#0d1117',
      title: ' The <world> & "us" ',
      description: 'Pins\u0000 on offices',
      className: 'globe big',
    });
    expect(svg).toMatch(
      /^<svg viewBox="-0.5 -0.5 61 61" xmlns="http:\/\/www.w3.org\/2000\/svg" class="globe big" role="img" aria-label="The &lt;world&gt; &amp; &quot;us&quot;"><title>The &lt;world&gt; &amp; &quot;us&quot;<\/title><desc>Pins on offices<\/desc><rect x="-0.5" y="-0.5" width="100%" height="100%" fill="#0d1117"\/>/,
    );
    expect(globe.getSVG({ backgroundColor: 'Transparent' })).not.toContain(
      '<rect',
    );
    expect(globe.getSVG({ description: 'alone' })).not.toContain('<desc>');
    expect(() => globe.getSVG({ title: 5 as any })).toThrow(
      new TypeError('title must be a string, got 5'),
    );
  });

  it('refuses a setting of getSVG that it cannot draw, naming it', () => {
    const cases: [object, Error][] = [
      [
        { center: { lat: 91, lng: 0 } },
        new RangeError('center.lat must be between -90 and 90, got 91'),
      ],
      [
        { center: { lat: 0, lng: NaN } },
        new TypeError('center.lng must be a finite number, got NaN'),
      ],
      [
        { center: 'Paris' },
        new TypeError('center must be an object with lat and lng, got "Paris"'),
      ],
      [
        { color: 'red;x' },
        new RangeError('color must be a CSS colour, got "red;x"'),
      ],
      [
        { color: 'rgb(1, 2, 3))' },
        new RangeError('color must be a CSS colour, got "rgb(1, 2, 3))"'),
      ],
      [{ radius: -0.1 }, new RangeError('radius must be 0 or more, got -0.1')],
      [
        { radius: '1' },
        new TypeError('radius must be a finite number, got "1"'),
      ],
      [{ limb: null }, new TypeError('limb must be an object, got object')],
      [
        { limb: { size: 1.5 } },
        new RangeError('limb.size must be between 0 and 1, got 1.5'),
      ],
      [
        { limb: { opacity: -1 } },
        new RangeError('limb.opacity must be between 0 and 1, got -1'),
      ],
    ];
    for (const [settings, error] of cases) {
      expect(() => globe.getSVG(settings as any)).toThrow(error);
    }
    // A colour function with balanced brackets, and any longitude for the
    // centre: `spin` turns it on and on.
    expect(
      globe.getSVG({ color: 'color-mix(in oklab, red 40%, blue)' }),
    ).toContain('stroke="color-mix(in oklab, red 40%, blue)"');
    expect(dotsOf(globe.getSVG({ center: { lat: 0, lng: 540 } })).length).toBe(
      dotsOf(globe.getSVG({ center: { lat: 0, lng: 180 } })).length,
    );
  });

  it('draws a pin where it is, on the views that face it', () => {
    const pins = new DottedGlobe<{ name: string }>({ height: 60 });
    const paris = pins.addPin({
      lat: 48.85,
      lng: 2.35,
      data: { name: 'Paris' },
    });
    expect(paris).toEqual({ lat: 48.85, lng: 2.35, data: { name: 'Paris' } });
    pins.addPin({
      lat: 0,
      lng: 60,
      svgOptions: { color: '#e8590c', radius: 1 },
    });
    pins.addPin({ lat: -33.87, lng: 151.21 });
    const center = { lat: 20, lng: 0 };
    const drawn = pinsOf(pins.getSVG({ center, radius: 0.25 }));
    // Sydney does not face the viewer.
    expect(drawn).toHaveLength(2);
    const [x, y] = project(paris, center);
    expect(drawn[0]).toEqual({
      cx: +x.toFixed(2),
      cy: +y.toFixed(2),
      r: 0.5,
      rest: '',
    });
    const [x2, y2] = project({ lat: 0, lng: 60 }, center);
    expect(drawn[1]).toEqual({
      cx: +x2.toFixed(2),
      cy: +y2.toFixed(2),
      r: 1,
      rest: ' fill="#e8590c"',
    });
    // At the centre of the view, a pin is at the centre of the disc.
    expect(pinsOf(pins.getSVG({ center: paris }))[0]).toMatchObject({
      cx: 30,
      cy: 30,
      r: 0.6,
    });
    // The returned pin is a copy: the stored one is still at 48.85° N.
    paris.lat = 0;
    expect(pinsOf(pins.getSVG({ center: paris }))[0].cy).toBeLessThan(10);
  });

  it('refuses a pin it cannot place or draw', () => {
    const pins = new DottedGlobe({ height: 10 });
    const cases: [unknown, Error][] = [
      [
        { lat: 91, lng: 0 },
        new RangeError('pin.lat must be between -90 and 90, got 91'),
      ],
      [
        { lat: 0, lng: -181 },
        new RangeError('pin.lng must be between -180 and 180, got -181'),
      ],
      [
        { lat: '1', lng: 0 },
        new TypeError('pin.lat must be a finite number, got "1"'),
      ],
      [
        undefined,
        new TypeError('pin must be an object with lat and lng, got undefined'),
      ],
      [
        { lat: 0, lng: 0, svgOptions: { color: 'nope;' } },
        new RangeError('svgOptions.color must be a CSS colour, got "nope;"'),
      ],
      [
        { lat: 0, lng: 0, svgOptions: { radius: -1 } },
        new RangeError('svgOptions.radius must be 0 or more, got -1'),
      ],
    ];
    for (const [pin, error] of cases) {
      expect(() => pins.addPin(pin as any)).toThrow(error);
    }
    expect(pinsOf(pins.getSVG())).toEqual([]);
  });

  describe('arcs', () => {
    const arcGlobe = (...arcs: Parameters<DottedGlobe['addArc']>[0][]) => {
      const g = new DottedGlobe({ height: 60 });
      for (const arc of arcs) g.addArc(arc);
      return g;
    };
    const close = (actual: XY, expected: XY) => {
      expect(actual[0]).toBeCloseTo(expected[0], 1);
      expect(actual[1]).toBeCloseTo(expected[1], 1);
    };

    it('follows the great circle, a point for each unit of its length', () => {
      const from = { lat: 0, lng: -30 };
      const to = { lat: 0, lng: 30 };
      const g = arcGlobe({ from, to });
      const [path] = arcsOf(g.getSVG());
      // 60° on a radius of 30 is 31.4 units: 32 steps.
      expect(path).toHaveLength(33);
      close(path[0], [15, 30]);
      close(path[32], [45, 30]);
      for (const [, y] of path) expect(y).toBe(30);
      // Off the equator too, each point is on the great circle: from New York
      // to London, the points at even steps of its angle, worked out here
      // from the spherical interpolation of the two places.
      const ny = { lat: 40.71, lng: -74 };
      const london = { lat: 51.51, lng: -0.13 };
      const center = { lat: 45, lng: -40 };
      const [north] = arcsOf(
        arcGlobe({ from: ny, to: london }).getSVG({ center }),
      );
      const vector = ({ lat, lng }: { lat: number; lng: number }) => [
        Math.cos(lat * RADIANS) * Math.cos(lng * RADIANS),
        Math.cos(lat * RADIANS) * Math.sin(lng * RADIANS),
        Math.sin(lat * RADIANS),
      ];
      const [a, b] = [vector(ny), vector(london)];
      const angle = Math.acos(a.reduce((sum, v, i) => sum + v * b[i], 0));
      expect(north).toHaveLength(Math.ceil(angle * R) + 1);
      north.forEach((point, i) => {
        const t = i / (north.length - 1);
        const [x, y, z] = a.map(
          (v, k) =>
            (Math.sin((1 - t) * angle) * v + Math.sin(t * angle) * b[k]) /
            Math.sin(angle),
        );
        const place = {
          lat: Math.asin(z) / RADIANS,
          lng: Math.atan2(y, x) / RADIANS,
        };
        close(point, project(place, center));
      });
      // It bends north of the straight line between the two cities.
      const middle = north[Math.floor(north.length / 2)];
      const line = (north[0][1] + north[north.length - 1][1]) / 2;
      expect(middle[1]).toBeLessThan(line - 0.3);
    });

    it('stops at the limb where it goes behind the sphere, and draws nothing of an arc behind it', () => {
      const g = arcGlobe(
        { from: { lat: 0, lng: 0 }, to: { lat: 0, lng: 179 } },
        { from: { lat: 0, lng: 120 }, to: { lat: 0, lng: 170 } },
      );
      const paths = arcsOf(g.getSVG());
      // The first faces the viewer up to 90°, at the right of the disc.
      expect(paths).toHaveLength(1);
      close(paths[0][0], [30, 30]);
      close(paths[0][paths[0].length - 1], [60, 30]);
      // From the other side, the second shows from 120° (the left of the
      // disc, 90° from the centre) to 170°: the part of the arc that faces
      // the view is found past a whole turn.
      const [, second] = arcsOf(g.getSVG({ center: { lat: 0, lng: -150 } }));
      close(second[0], [0, 30]);
      close(
        second[second.length - 1],
        project({ lat: 0, lng: 170 }, { lat: 0, lng: -150 }),
      );
    });

    it('goes through the North Pole between two antipodes, and through 0° between the poles', () => {
      const g = arcGlobe(
        { from: { lat: 0, lng: 0 }, to: { lat: 0, lng: 180 } },
        { from: { lat: 90, lng: 0 }, to: { lat: -90, lng: 0 } },
        { from: { lat: 10, lng: 10 }, to: { lat: 10, lng: 10 } },
      );
      const [antipodes, poles, ...rest] = arcsOf(g.getSVG());
      expect(rest).toEqual([]);
      close(antipodes[0], [30, 30]);
      close(antipodes[antipodes.length - 1], [30, 0]);
      for (const [x] of antipodes) expect(x).toBeCloseTo(30, 2);
      close(poles[0], [30, 0]);
      close(poles[poles.length - 1], [30, 60]);
      for (const [x] of poles) expect(x).toBeCloseTo(30, 2);
    });

    it('draws nothing of an arc along the limb, and writes its own colour and width', () => {
      const g = arcGlobe(
        { from: { lat: -10, lng: 90 }, to: { lat: 10, lng: 90 } },
        {
          from: { lat: 0, lng: 0 },
          to: { lat: 10, lng: 10 },
          svgOptions: { color: '#0969da', width: 0.5 },
        },
      );
      const svg = g.getSVG({ color: 'red' });
      expect(arcsOf(svg)).toHaveLength(1);
      expect(svg).toMatch(
        /<g data-arc="" fill="none" stroke="red" stroke-width="0.2" stroke-linecap="round" stroke-linejoin="round"><path d="M30 30L[^"]*" stroke="#0969da" stroke-width="0.5"\/><\/g>/,
      );
    });

    it('refuses an arc it cannot place or draw', () => {
      const g = new DottedGlobe({ height: 10 });
      const cases: [unknown, Error][] = [
        [
          null,
          new TypeError('arc must be an object with from and to, got object'),
        ],
        [
          { to: { lat: 0, lng: 0 } },
          new TypeError(
            'arc.from must be an object with lat and lng, got undefined',
          ),
        ],
        [
          { from: { lat: 0, lng: 0 }, to: { lat: -95, lng: 0 } },
          new RangeError('arc.to.lat must be between -90 and 90, got -95'),
        ],
        [
          {
            from: { lat: 0, lng: 0 },
            to: { lat: 0, lng: 1 },
            svgOptions: { width: -2 },
          },
          new RangeError('svgOptions.width must be 0 or more, got -2'),
        ],
        [
          {
            from: { lat: 0, lng: 0 },
            to: { lat: 0, lng: 1 },
            svgOptions: { color: 7 },
          },
          new TypeError('svgOptions.color must be a CSS colour, got 7'),
        ],
      ];
      for (const [arc, error] of cases) {
        expect(() => g.addArc(arc as any)).toThrow(error);
      }
      const arc = { from: { lat: 1, lng: 2 }, to: { lat: 3, lng: 4 } };
      const stored = g.addArc(arc);
      expect(stored).toEqual(arc);
      expect(stored).not.toBe(arc);
    });
  });

  it('builds the grid of a height once, and keeps at most 16', () => {
    clearGlobeCache();
    const first = new DottedGlobe({ height: 30 }).getSVG();
    for (let height = 1; height <= 17; height += 1) new DottedGlobe({ height });
    // The first grid was dropped, and is built again the same.
    expect(new DottedGlobe({ height: 30 }).getSVG()).toBe(first);
  });
});

describe('spin', () => {
  // A stand-in for the element and the browser's animation frames.
  const setup = ({ reduced = false, width = 610 } = {}) => {
    const listeners = new Map<string, (event: object) => void>();
    const element = {
      innerHTML: '',
      clientWidth: width,
      clientHeight: width,
      style: { touchAction: '', cursor: '' },
      addEventListener: (type: string, listener: (event: object) => void) =>
        listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
      setPointerCapture: vi.fn(),
    } satisfies SpinTarget;
    let queued: ((time: number) => void) | undefined;
    let handles = 0;
    vi.stubGlobal('requestAnimationFrame', (callback: (t: number) => void) => {
      queued = callback;
      return (handles += 1);
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
      queued = undefined;
    });
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: reduced && query === '(prefers-reduced-motion: reduce)',
    }));
    const frame = (time: number) => {
      const callback = queued;
      queued = undefined;
      callback?.(time);
    };
    const fire = (type: string, event: object = {}) =>
      listeners.get(type)?.(event);
    return {
      element,
      listeners,
      frame,
      fire,
      pending: () => queued !== undefined,
    };
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws the first frame before it returns, then turns the globe as the Earth turns', () => {
    const { element, frame, pending } = setup();
    const frames: { lat: number; lng: number }[] = [];
    const spinner = spin(element, globe, {
      center: { lat: 20, lng: 0 },
      outline: true,
      onFrame: (center) => frames.push(center),
    });
    expect(element.innerHTML).toBe(
      globe.getSVG({ center: { lat: 20, lng: 0 }, outline: true }),
    );
    expect(frames).toEqual([{ lat: 20, lng: 0 }]);
    // The first frame sets the clock; a second later the centre is 10° west.
    frame(1000);
    expect(frames).toHaveLength(1);
    frame(2000);
    expect(frames.at(-1)).toEqual({ lat: 20, lng: -10 });
    expect(element.innerHTML).toBe(
      globe.getSVG({ center: { lat: 20, lng: -10 }, outline: true }),
    );
    // Past -180° it goes on from 180°.
    frame(20_000);
    expect(frames.at(-1)!.lng).toBeCloseTo(170, 9);
    expect(pending()).toBe(true);
    spinner.stop();
    expect(pending()).toBe(false);
  });

  it('turns by dragging, and stops when the reader asks for reduced motion', () => {
    const { element, frame, fire, pending, listeners } = setup({
      reduced: true,
    });
    const frames: { lat: number; lng: number }[] = [];
    spin(element, globe, { onFrame: (center) => frames.push(center) });
    expect(element.style).toEqual({ touchAction: 'none', cursor: 'grab' });
    expect([...listeners.keys()]).toEqual([
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
    ]);
    // No motion: nothing waits for a frame.
    expect(pending()).toBe(false);
    fire('pointermove', { clientX: 50, clientY: 50 });
    expect(pending()).toBe(false);
    fire('pointerdown', { clientX: 100, clientY: 100, pointerId: 7 });
    expect(element.setPointerCapture).toHaveBeenCalledWith(7);
    // The disc's radius is 300 of the element's 610 pixels: a drag of 300
    // pixels turns the globe by a radian.
    fire('pointermove', { clientX: 400, clientY: 100, pointerId: 7 });
    frame(16);
    expect(frames.at(-1)!.lng).toBeCloseTo(-180 / Math.PI, 9);
    // Down by far more than 90°: the centre stops at the North Pole.
    fire('pointermove', { clientX: 100, clientY: 5000, pointerId: 7 });
    frame(32);
    expect(frames.at(-1)).toEqual({ lat: 90, lng: 0 });
    fire('pointerup', { pointerId: 7 });
    frame(48);
    expect(pending()).toBe(false);
    expect(frames).toHaveLength(3);
  });

  it('starts again after a drag without a jump, and reads a degree a pixel from an element with no size', () => {
    const { element, frame, fire } = setup({ width: 0 });
    const frames: { lat: number; lng: number }[] = [];
    spin(element, globe, {
      speed: -20,
      onFrame: (center) => frames.push(center),
    });
    frame(0);
    frame(500);
    expect(frames.at(-1)).toEqual({ lat: 0, lng: 10 });
    fire('pointerdown', { clientX: 0, clientY: 0, pointerId: 1 });
    fire('pointermove', { clientX: -5, clientY: -3, pointerId: 1 });
    frame(1000);
    expect(frames.at(-1)).toEqual({ lat: -3, lng: 15 });
    fire('pointercancel', { pointerId: 1 });
    // The time of the drag is not turned: the clock starts again.
    frame(5000);
    expect(frames).toHaveLength(3);
    frame(5100);
    expect(frames.at(-1)!.lng).toBeCloseTo(17, 9);
  });

  it('follows the pointer that started the drag, and no other', () => {
    const { element, frame, fire, pending } = setup();
    const frames: { lat: number; lng: number }[] = [];
    spin(element, globe, {
      speed: 0,
      onFrame: (center) => frames.push(center),
    });
    // A second finger lands while the first drags: it takes nothing over.
    fire('pointerdown', { clientX: 100, clientY: 100, pointerId: 1 });
    fire('pointerdown', { clientX: 400, clientY: 100, pointerId: 2 });
    expect(element.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(element.setPointerCapture).toHaveBeenCalledWith(1);
    fire('pointermove', { clientX: 700, clientY: 400, pointerId: 2 });
    fire('pointermove', { clientX: 105, clientY: 100, pointerId: 1 });
    frame(16);
    // 5 of the disc's 300 pixels: 5/300 of a radian.
    expect(frames.at(-1)!.lng).toBeCloseTo((-5 * 180) / Math.PI / 300, 9);
    expect(frames.at(-1)!.lat).toBe(0);
    // The second finger lifts: the first still turns the globe.
    fire('pointerup', { pointerId: 2 });
    fire('pointermove', { clientX: 400, clientY: 100, pointerId: 1 });
    frame(32);
    expect(frames.at(-1)!.lng).toBeCloseTo(-180 / Math.PI, 9);
    // The first lifts: the drag ends, and a move draws nothing.
    fire('pointercancel', { pointerId: 1 });
    fire('pointermove', { clientX: 100, clientY: 100, pointerId: 1 });
    frame(48);
    expect(frames).toHaveLength(3);
    expect(pending()).toBe(false);
    // Then any pointer can start the next drag.
    fire('pointerdown', { clientX: 0, clientY: 0, pointerId: 2 });
    expect(element.setPointerCapture).toHaveBeenLastCalledWith(2);
    fire('pointermove', { clientX: 0, clientY: 30, pointerId: 2 });
    frame(64);
    expect(frames.at(-1)).toEqual({
      lat: expect.closeTo(18 / Math.PI, 9),
      lng: frames[2]!.lng,
    });
  });

  it('stops, from onFrame too, and leaves the element alone without drag', () => {
    const { element, frame, fire, listeners, pending } = setup();
    let count = 0;
    const spinner = spin(element, globe, {
      onFrame: () => {
        count += 1;
        if (count === 2) spinner.stop();
      },
    });
    frame(0);
    frame(100);
    expect(count).toBe(2);
    expect(pending()).toBe(false);
    expect(listeners.size).toBe(0);
    fire('pointerdown', { clientX: 0, clientY: 0, pointerId: 1 });
    expect(element.setPointerCapture).not.toHaveBeenCalled();

    const still = setup();
    spin(still.element, globe, { drag: false, speed: 0 }).stop();
    expect(still.listeners.size).toBe(0);
    expect(still.element.style).toEqual({ touchAction: '', cursor: '' });
    expect(still.element.innerHTML).toBe(globe.getSVG());
  });

  it('gives the element back its touch-action and cursor when it stops', () => {
    const plain = setup();
    const spinner = spin(plain.element, globe, { speed: 0 });
    expect(plain.element.style).toEqual({
      touchAction: 'none',
      cursor: 'grab',
    });
    spinner.stop();
    expect(plain.element.style).toEqual({ touchAction: '', cursor: '' });

    // Styles the page set before are the ones that come back.
    const styled = setup();
    styled.element.style.cursor = 'pointer';
    styled.element.style.touchAction = 'pan-y';
    const other = spin(styled.element, globe, { speed: 0 });
    expect(styled.element.style).toEqual({
      touchAction: 'none',
      cursor: 'grab',
    });
    other.stop();
    expect(styled.element.style).toEqual({
      touchAction: 'pan-y',
      cursor: 'pointer',
    });
  });

  it('refuses a speed or a setting it cannot draw before it starts', () => {
    const { element, pending } = setup();
    expect(() => spin(element, globe, { speed: '10' as any })).toThrow(
      new TypeError('speed must be a finite number, got string'),
    );
    expect(() => spin(element, globe, { speed: Infinity })).toThrow(
      new TypeError('speed must be a finite number, got Infinity'),
    );
    expect(() => spin(element, globe, { center: { lat: 99, lng: 0 } })).toThrow(
      new RangeError('center.lat must be between -90 and 90, got 99'),
    );
    expect(() => spin(element, globe, { center: null as any })).toThrow(
      new TypeError('center.lat must be a finite number, got undefined'),
    );
    expect(pending()).toBe(false);
    expect(element.innerHTML).toBe('');
  });
});
