// `dotted-world-map/globe`: the world as a dotted globe, the half of a sphere
// of dots that faces the viewer (an orthographic view), drawn as an SVG
// string. It needs no DOM and no GPU, so it draws on the server, at the edge,
// into a file or an `<img>`. `spin` turns one in the browser by drawing it
// again on each frame.
import inside from '@turf/boolean-point-in-polygon';
import { getWorld } from '../outlines';

export { spin } from './spin';
export type { SpinOptions, SpinTarget, Spinner } from './spin';

/** A place on the Earth, in degrees: north and east are positive. */
export interface LatLng {
  lat: number;
  lng: number;
}

export interface GlobeSettings {
  /**
   * The globe's diameter in grid units. One unit is the distance between two
   * neighbouring dots of a row: the dots lie in rows of latitude √3 / 2 apart,
   * one unit apart in each row, and every other row is half a unit further
   * east, as on the diagonal grid of `DottedMap`. A globe of `height: 60` has
   * about 13,000 places for a dot on its sphere, and land on about 3,800.
   */
  height: number;
}

export interface GlobePinOptions {
  color?: string;
  /** In grid units. Default: twice the globe's `radius`, so 0.6. */
  radius?: number;
}

/** `TData` is the type of the pin's `data`: the type argument of its globe. */
export interface GlobePin<TData = unknown> {
  /** From -90 to 90. */
  lat: number;
  /** From -180 to 180. */
  lng: number;
  data?: TData;
  svgOptions?: GlobePinOptions;
}

export interface ArcOptions {
  /** Default: the globe's `color`. */
  color?: string;
  /** The width of the line, in grid units. Default: 0.2. */
  width?: number;
}

/** The shortest way over the sphere between two places: a great circle. */
export interface Arc {
  from: LatLng;
  to: LatLng;
  svgOptions?: ArcOptions;
}

/**
 * How a dot changes from the centre of the disc to its edge, the limb, so that
 * the sphere reads as 3D. Each is the factor a dot at the limb gets: a dot at
 * the centre gets 1, and a dot between gets a share of each by its depth, the
 * cosine of its angle from the centre.
 */
export interface Limb {
  /** Of the dot's radius, from 0 to 1. Default: 0.5. */
  size?: number;
  /** Of the dot's opacity, from 0 to 1. Default: 1, no fading. */
  opacity?: number;
}

export interface Outline {
  /** Default: the globe's `color`. */
  color?: string;
  /** In grid units. Default: 0.1. */
  width?: number;
}

export interface GlobeSvgSettings {
  /** The place at the centre of the view. Default: `{ lat: 0, lng: 0 }`. */
  center?: LatLng;
  /**
   * The colour of the dots, and of the pins, arcs and outline that set none of
   * their own. Default: `currentColor`.
   */
  color?: string;
  /** A rectangle under the globe. Default: `transparent`, none. */
  backgroundColor?: string;
  /** The radius of a dot at the centre, in grid units. Default: 0.3. */
  radius?: number;
  /** Default: `{ size: 0.5, opacity: 1 }`. `{ size: 1 }` draws every dot alike. */
  limb?: Limb;
  /**
   * A circle around the sphere: `true` for one in the globe's colour, 0.1
   * wide. Default: `false`.
   */
  outline?: boolean | Outline;
  /**
   * A colour for the dots of each country it lists, by its code
   * (`{ FRA: '#e11d48' }`), checked as `DottedMap`'s `getSVG` checks it. It
   * goes on the country's `<g data-country>` as its `color`, with
   * `stroke="currentColor"`: a dot of the globe is drawn by its `stroke`, so
   * page CSS that sets `stroke` or `color` on the group still wins. A code
   * that is not in `countries.geo.json` throws `Invalid country codes: …`.
   */
  countryColors?: Readonly<Record<string, string>>;
  /** The globe's name for a screen reader, as `DottedMap`'s `getSVG` takes it. */
  title?: string;
  /** A sentence after the `title`, as `DottedMap`'s `getSVG` takes it. */
  description?: string;
  /** The `class` of the root `<svg>`. */
  className?: string;
}

// The grid of a globe of one height: the unit vector of each dot on land, its
// country's dots one after the other, in the order of each country's first
// dot from the North Pole.
interface SphereGrid {
  /** x, y and z of each dot: x toward 0° 0°, y toward 0° 90° E, z north. */
  xyz: Float64Array;
  /** The code of each country that has a dot. */
  countries: string[];
  /** The dots of `countries[i]` are from `starts[i]` up to `starts[i + 1]`. */
  starts: number[];
}

const RADIANS = Math.PI / 180;
// The distance between two rows: the rows of a diagonal grid.
const ROW = Math.sqrt(3) / 2;
// The most places for a dot that one sphere holds, as `DottedMap` builds no
// grid with more cells: each is a point-in-polygon test.
const MAX_CELLS = 1_000_000;
const CACHE_LIMIT = 16;
const CACHE = new Map<number, SphereGrid>();
// The steps of depth from the limb to the centre: a dot's size and opacity
// are those of its step.
const LEVELS = 8;

// The error for a value that an option refuses, as the map's: a string in
// quotes, a number as it is, and the type of anything else.
const refused = (
  option: string,
  rule: string,
  value: unknown,
  Kind = typeof value === 'string' ? RangeError : TypeError,
): Error =>
  new Kind(
    `${option} must be ${rule}, got ${
      typeof value === 'string'
        ? JSON.stringify(value)
        : typeof value === 'number'
          ? value
          : typeof value
    }`,
  );

// The colours `DottedMap` takes: a hex colour, a word (a named colour,
// `currentColor`, `transparent`), or a CSS colour function or `var()` with
// nothing inside but letters, digits, spaces, brackets and `. , % / + - #`,
// whose brackets are balanced.
const HEX_OR_WORD = /^(#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|[a-z]+)$/i;
const COLOR_FUNCTION =
  /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|var)\([a-z\d .,%/+\-#()]*\)$/i;

const isColor = (color: string): boolean => {
  if (HEX_OR_WORD.test(color)) return true;
  if (!COLOR_FUNCTION.test(color) || /url\(/i.test(color)) return false;
  let depth = 0;
  for (let i = 0; i < color.length; i += 1) {
    if (color[i] === '(') depth += 1;
    else if (color[i] === ')' && --depth === 0) return i === color.length - 1;
  }
  return false;
};

const checkColor = (option: string, value: unknown): string => {
  const color = typeof value === 'string' ? value.trim() : value;
  if (typeof color !== 'string' || !isColor(color)) {
    throw refused(option, 'a CSS colour', value);
  }
  return color;
};

// A finite number from `min` to `max`.
const checkNumber = (
  option: string,
  value: unknown,
  min: number,
  max = Infinity,
): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw refused(option, 'a finite number', value, TypeError);
  }
  if (value < min || value > max) {
    const rule =
      max === Infinity ? `${min} or more` : `between ${min} and ${max}`;
    throw refused(option, rule, value, RangeError);
  }
  return value;
};

// A place: `lat` from -90 to 90 and `lng` from -180 to 180. A view's centre
// takes any finite `lng`: `spin` turns it on and on.
const checkPlace = (option: string, value: unknown, anyLng = false) => {
  if (typeof value !== 'object' || value === null) {
    throw refused(option, 'an object with lat and lng', value, TypeError);
  }
  const { lat, lng } = value as LatLng;
  return {
    lat: checkNumber(`${option}.lat`, lat, -90, 90),
    lng: anyLng
      ? checkNumber(`${option}.lng`, lng, -Infinity)
      : checkNumber(`${option}.lng`, lng, -180, 180),
  };
};

const XML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

// Every string written into the SVG goes through this one function.
const escape = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => XML_ENTITIES[char]);

// What XML 1.0 cannot hold, not even as a character reference.
const NOT_XML = /[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

// A `title`, a `description` or a `className` as it is written: '' for none.
const checkText = (option: string, value: unknown): string => {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw refused(option, 'a string', value);
  return escape(value.replace(NOT_XML, '').trim());
};

// A number as the SVG holds it: with at most 2 decimals, a hundredth of the
// distance between two dots. A frame is written many times a second, and the
// third decimal of the flat map would make it a tenth longer.
const short = (value: number): number => Math.round(value * 100) / 100;

// The unit vector of a place.
const toVector = ({ lat, lng }: LatLng): [number, number, number] => {
  const cosLat = Math.cos(lat * RADIANS);
  return [
    cosLat * Math.cos(lng * RADIANS),
    cosLat * Math.sin(lng * RADIANS),
    Math.sin(lat * RADIANS),
  ];
};

const checkHeight = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    const got = typeof value === 'number' ? value : typeof value;
    throw new RangeError(`height must be a positive finite number, got ${got}`);
  }
  return value;
};

// The rows of a sphere of `height`: each is a latitude and its number of dots.
// The rows are √3 / 2 apart over the sphere, from the North Pole down, half a
// row from each pole, and the dots of a row are one unit apart.
const rowsOf = (height: number) => {
  const radius = height / 2;
  const count = Math.max(1, Math.round((Math.PI * radius) / ROW));
  return Array.from({ length: count }, (_, row) => {
    const lat = 90 - ((row + 0.5) * 180) / count;
    const dots = Math.round(2 * Math.PI * radius * Math.cos(lat * RADIANS));
    return { lat, dots: Math.max(1, dots) };
  });
};

// A ring that goes once around the Earth, as Antarctica's does, holds a pole.
// In longitude and latitude it is cut at 180°, and its two ends are joined
// along their own latitude, which leaves the land around the pole out. The
// copy returned joins them through the pole instead. Any other ring is
// returned as it is.
const throughPole = (ring: number[][]): number[][] => {
  let winding = 0;
  let cut = 0;
  for (let i = 1; i < ring.length; i += 1) {
    let step = ring[i][0] - ring[i - 1][0];
    if (Math.abs(step) > 180) {
      cut = i;
      step -= Math.sign(step) * 360;
    }
    winding += step;
  }
  if (!cut || Math.abs(winding) < 180) return ring;
  const [before, after] = [ring[cut - 1], ring[cut]];
  const pole = before[1] < 0 ? -90 : 90;
  return [
    ...ring.slice(0, cut),
    [Math.sign(before[0]) * 180, pole],
    [Math.sign(after[0]) * 180, pole],
    ...ring.slice(cut),
  ];
};

const buildGrid = (height: number): SphereGrid => {
  const rows = rowsOf(height);
  const cells = rows.reduce((sum, { dots }) => sum + dots, 0);
  if (cells > MAX_CELLS) {
    throw new RangeError(
      `A globe of height ${height} has ${cells} places for a dot, above the limit of ${MAX_CELLS}: lower height`,
    );
  }
  // Each polygon with its box (west, south, east, north), so that a place is
  // tested only against the polygons whose box holds it.
  const polygons = getWorld().features.flatMap(({ id, geometry }) =>
    geometry.coordinates.map(([outer, ...holes]) => {
      const ring = throughPole(outer);
      const lngs = ring.map(([lng]) => lng);
      const lats = ring.map(([, lat]) => lat);
      return {
        polygon: { type: 'Polygon' as const, coordinates: [ring, ...holes] },
        box: [
          Math.min(...lngs),
          Math.min(...lats),
          Math.max(...lngs),
          Math.max(...lats),
        ],
        country: id,
      };
    }),
  );
  // The dots of each country, in the order of its first dot.
  const byCountry = new Map<string, number[]>();
  rows.forEach(({ lat, dots }, row) => {
    const shift = row % 2 ? 0.5 : 0;
    for (let dot = 0; dot < dots; dot += 1) {
      const lng = -180 + ((dot + shift) * 360) / dots;
      // A place on a border is in the first of its countries.
      const found = polygons.find(
        ({ polygon, box }) =>
          lng >= box[0] &&
          lat >= box[1] &&
          lng <= box[2] &&
          lat <= box[3] &&
          inside([lng, lat], polygon),
      );
      if (found) {
        let list = byCountry.get(found.country);
        if (!list) byCountry.set(found.country, (list = []));
        list.push(...toVector({ lat, lng }));
      }
    }
  });
  const xyz = new Float64Array(
    [...byCountry.values()].reduce((sum, list) => sum + list.length, 0),
  );
  const starts = [0];
  for (const list of byCountry.values()) {
    xyz.set(list, starts[starts.length - 1] * 3);
    starts.push(starts[starts.length - 1] + list.length / 3);
  }
  return { xyz, countries: [...byCountry.keys()], starts };
};

// The grids, least recently used first: a hit sets its key again.
const getGrid = (height: number): SphereGrid => {
  let grid = CACHE.get(height);
  if (grid) {
    CACHE.delete(height);
  } else {
    grid = buildGrid(height);
    if (CACHE.size >= CACHE_LIMIT) {
      CACHE.delete(CACHE.keys().next().value as number);
    }
  }
  CACHE.set(height, grid);
  return grid;
};

/** Empties the cache of computed globes, which holds at most 16 of them. */
export const clearGlobeCache = (): void => {
  CACHE.clear();
};

const dot = (a: number[], b: number[]): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// The points of the arc from `from` to `to` that face the viewer, as path
// data, for a view whose centre is the unit vector `view`, on a sphere of
// `radius` grid units: a point for each unit of its length, or closer.
// `place` gives a unit vector's position in the SVG.
const arcPath = (
  from: number[],
  to: number[],
  view: number[],
  radius: number,
  place: (v: number[]) => string,
): string => {
  // `side` is the part of `to` at 90° from `from`, in the arc's plane: its
  // length is the sine of the arc's angle. The angle from both the sine and
  // the cosine stays exact near 0° and 180°, where `acos` alone does not: two
  // equal places have no arc.
  const cos = dot(from, to);
  let side = to.map((v, i) => v - cos * from[i]);
  const angle = Math.atan2(Math.hypot(...side), cos);
  if (angle < 1e-9) return '';
  // Two antipodes have no one arc between them: it goes through the North
  // Pole, or for the poles themselves through 0° of longitude.
  if (Math.hypot(...side) < 1e-9) {
    side = Math.hypot(from[0], from[1]) < 1e-9 ? [1, 0, 0] : [0, 0, 1];
    side = side.map((v, i) => v - dot(side, from) * from[i]);
  }
  const length = Math.hypot(...side);
  side = side.map((v) => v / length);
  // The point at `t` along the arc is `from · cos t + side · sin t`, and its
  // depth toward the viewer is `a cos t + b sin t`: the cosine of `t - top`
  // times the length of (a, b). It faces the viewer from `top - 90°` to
  // `top + 90°`, a window that may lie a turn further on. An arc along the
  // limb, at a depth of 0 all the way, faces it nowhere.
  const a = dot(from, view);
  const b = dot(side, view);
  if (Math.hypot(a, b) < 1e-12) return '';
  const top = Math.atan2(b, a);
  let path = '';
  for (const turn of [0, 2 * Math.PI]) {
    const start = Math.max(0, top - Math.PI / 2 + turn);
    const end = Math.min(angle, top + Math.PI / 2 + turn);
    if (end <= start) continue;
    const count = Math.max(1, Math.ceil((end - start) * radius));
    for (let i = 0; i <= count; i += 1) {
      const t = start + ((end - start) * i) / count;
      const point = from.map((v, k) => v * Math.cos(t) + side[k] * Math.sin(t));
      path += `${i ? 'L' : 'M'}${place(point)}`;
    }
  }
  return path;
};

/**
 * A dotted globe: the world's land as dots on a sphere, drawn as the
 * hemisphere that faces a given place. `TData` is the type of a pin's
 * `data`: `new DottedGlobe<{ name: string }>({ height: 60 })`.
 */
export class DottedGlobe<TData = unknown> {
  /** The globe's diameter, as it was asked for. */
  readonly height: number;
  private readonly grid: SphereGrid;
  private readonly pins: GlobePin<TData>[] = [];
  private readonly arcs: Arc[] = [];

  constructor(settings: GlobeSettings) {
    // `?? {}`: a call with no argument throws as one with `{}` does.
    this.height = checkHeight((settings ?? {}).height);
    this.grid = getGrid(this.height);
  }

  /**
   * Stores the pin, drawn at its place on each view that faces it, and
   * returns a copy of it. Throws a `TypeError` or a `RangeError` for a `lat`
   * outside ±90, a `lng` outside ±180, or `svgOptions` that cannot be drawn.
   */
  addPin(pin: GlobePin<TData>): GlobePin<TData> {
    const { lat, lng } = checkPlace('pin', pin);
    const { color, radius } = pin.svgOptions ?? {};
    if (color !== undefined) checkColor('svgOptions.color', color);
    if (radius !== undefined) checkNumber('svgOptions.radius', radius, 0);
    const stored = { ...pin, lat, lng };
    this.pins.push(stored);
    return { ...stored };
  }

  /**
   * Stores an arc along the great circle from `from` to `to`, drawn where it
   * faces the viewer, and returns a copy of it. Throws as `addPin` does for a
   * place, and for `svgOptions` that cannot be drawn.
   */
  addArc(arc: Arc): Arc {
    if (typeof arc !== 'object' || arc === null) {
      throw refused('arc', 'an object with from and to', arc, TypeError);
    }
    const from = checkPlace('arc.from', arc.from);
    const to = checkPlace('arc.to', arc.to);
    const { color, width } = arc.svgOptions ?? {};
    if (color !== undefined) checkColor('svgOptions.color', color);
    if (width !== undefined) checkNumber('svgOptions.width', width, 0);
    const stored = { ...arc, from, to };
    this.arcs.push(stored);
    return { ...stored };
  }

  /**
   * Writes the hemisphere that faces `center` as an SVG string. The `viewBox`
   * is `height + 1` wide and high, from -0.5, and the centre of the disc is
   * at `height / 2`. Throws a `TypeError` or a `RangeError` that names the
   * option when a setting, a colour of `countryColors` or a code that is not
   * a country cannot be drawn.
   */
  getSVG({
    center = { lat: 0, lng: 0 },
    color = 'currentColor',
    backgroundColor = 'transparent',
    radius = 0.3,
    limb = {},
    outline = false,
    countryColors,
    title,
    description,
    className,
  }: GlobeSvgSettings = {}): string {
    const view = checkPlace('center', center, true);
    const ink = checkColor('color', color);
    const background = checkColor('backgroundColor', backgroundColor);
    const dotRadius = checkNumber('radius', radius, 0);
    if (typeof limb !== 'object' || limb === null) {
      throw refused('limb', 'an object', limb, TypeError);
    }
    const { size = 0.5, opacity = 1 } = limb;
    checkNumber('limb.size', size, 0, 1);
    checkNumber('limb.opacity', opacity, 0, 1);
    let ring: Outline | undefined;
    if (outline === true) ring = {};
    else if (typeof outline === 'object' && outline !== null) ring = outline;
    else if (outline !== false) {
      throw refused('outline', 'a boolean or an object', outline, TypeError);
    }
    const colors = new Map<string, string>();
    if (countryColors !== undefined) {
      if (
        typeof countryColors !== 'object' ||
        countryColors === null ||
        Array.isArray(countryColors)
      ) {
        throw refused('countryColors', 'an object', countryColors, TypeError);
      }
      const ids = new Set(getWorld().features.map(({ id }) => id));
      const unknown = Object.keys(countryColors).filter((c) => !ids.has(c));
      if (unknown.length > 0) {
        throw new Error(`Invalid country codes: ${unknown.join(', ')}`);
      }
      for (const [code, value] of Object.entries(countryColors)) {
        colors.set(code, checkColor(`countryColors.${code}`, value));
      }
    }
    const name = checkText('title', title);
    const about = checkText('description', description);
    const classes = checkText('className', className);

    // The view: the unit vectors east, north and toward the viewer at the
    // centre. A place's position on the disc is its vector's east and north
    // parts, and it faces the viewer when the third part is above 0.
    const lat = view.lat * RADIANS;
    const lng = view.lng * RADIANS;
    const east = [-Math.sin(lng), Math.cos(lng), 0];
    const north = [
      -Math.sin(lat) * Math.cos(lng),
      -Math.sin(lat) * Math.sin(lng),
      Math.cos(lat),
    ];
    const toward = [
      Math.cos(lat) * Math.cos(lng),
      Math.cos(lat) * Math.sin(lng),
      Math.sin(lat),
    ];
    const r = this.height / 2;
    const position = (v: number[]) => [
      short(r + r * dot(v, east)),
      short(r - r * dot(v, north)),
    ];
    const place = (v: number[]) => position(v).join(' ');

    const drawn: string[] = [];
    // The background is a rectangle over the whole viewBox, under the globe,
    // and none for `transparent`, as the map writes it.
    if (!/^transparent$/i.test(background)) {
      drawn.push(
        `<rect x="-0.5" y="-0.5" width="100%" height="100%" fill="${escape(background)}"/>`,
      );
    }
    if (ring) {
      const stroke = checkColor('outline.color', ring.color ?? ink);
      const width = checkNumber('outline.width', ring.width ?? 0.1, 0);
      drawn.push(
        `<circle cx="${short(r)}" cy="${short(r)}" r="${short(r)}" fill="none" stroke="${escape(stroke)}" stroke-width="${short(width)}"/>`,
      );
    }

    // The dots of each country in a `<g data-country>` of their own, as the
    // map writes them, for the page's CSS; a country with no dot in view has
    // none. A dot is the round cap of a line of no length, `M x y h0`, and the
    // dots of a country at one depth share a `<path>`, whose `stroke-width` is
    // their diameter: one element for each country and depth, where a
    // `<circle>` for each dot made a browser draw a frame twice as slowly.
    // So the colour of a dot is a `stroke`: the globe's, on the group that
    // holds every country, and a colour of `countryColors` as the country's
    // `color`, with `stroke="currentColor"`. The depth is rounded to one of
    // `LEVELS` steps, which no render shows, for the size and the opacity of
    // the limb (see `Limb`).
    const levels = size === 1 && opacity === 1 ? 0 : LEVELS;
    const { xyz, countries, starts } = this.grid;
    const [ex, ey] = east;
    const [nx, ny, nz] = north;
    const [tx, ty, tz] = toward;
    drawn.push(`<g stroke="${escape(ink)}" stroke-linecap="round">`);
    countries.forEach((country, index) => {
      const atDepth: string[] = Array(levels + 1).fill('');
      let any = false;
      for (let i = starts[index]; i < starts[index + 1]; i += 1) {
        const x = xyz[i * 3];
        const y = xyz[i * 3 + 1];
        const z = xyz[i * 3 + 2];
        const depth = x * tx + y * ty + z * tz;
        if (depth <= 0) continue;
        const cx = short(r + r * (x * ex + y * ey));
        const cy = short(r - r * (x * nx + y * ny + z * nz));
        atDepth[Math.round(depth * levels)] += `M${cx} ${cy}h0`;
        any = true;
      }
      if (!any) return;
      let hook = ` data-country="${escape(country)}"`;
      const own = colors.get(country);
      if (own) hook += ` stroke="currentColor" color="${escape(own)}"`;
      let paths = '';
      atDepth.forEach((d, level) => {
        if (!d) return;
        const share = levels ? level / levels : 1;
        const width = short(2 * dotRadius * (size + (1 - size) * share));
        const fade = short(opacity + (1 - opacity) * share);
        paths += `<path d="${d}" stroke-width="${width}"${fade < 1 ? ` opacity="${fade}"` : ''}/>`;
      });
      drawn.push(`<g${hook}>${paths}</g>`);
    });
    drawn.push('</g>');

    // The arcs, then the pins over them, each group written with nothing in
    // it too, so the markup has the same shape whatever faces the viewer.
    let arcs = '';
    for (const { from, to, svgOptions } of this.arcs) {
      const d = arcPath(toVector(from), toVector(to), toward, r, place);
      if (!d) continue;
      const own = svgOptions?.color;
      const width = svgOptions?.width;
      arcs += `<path d="${d}"${own ? ` stroke="${escape(checkColor('svgOptions.color', own))}"` : ''}${width === undefined ? '' : ` stroke-width="${short(checkNumber('svgOptions.width', width, 0))}"`}/>`;
    }
    drawn.push(
      `<g data-arc="" fill="none" stroke="${escape(ink)}" stroke-width="0.2" stroke-linecap="round" stroke-linejoin="round">${arcs}</g>`,
    );
    let pins = '';
    for (const pin of this.pins) {
      const v = toVector(pin);
      if (dot(v, toward) <= 0) continue;
      const own = pin.svgOptions?.color;
      const size = pin.svgOptions?.radius;
      const pinRadius =
        size === undefined
          ? 2 * dotRadius
          : checkNumber('svgOptions.radius', size, 0);
      const [cx, cy] = position(v);
      pins += `<circle cx="${cx}" cy="${cy}" r="${short(pinRadius)}"${own ? ` fill="${escape(checkColor('svgOptions.color', own))}"` : ''}/>`;
    }
    drawn.push(`<g data-pin="" fill="${escape(ink)}">${pins}</g>`);

    let accessibility = 'aria-hidden="true"';
    if (name) {
      if (about) drawn.unshift(`<desc>${about}</desc>`);
      drawn.unshift(`<title>${name}</title>`);
      accessibility = `role="img" aria-label="${name}"`;
    }
    const root = classes ? ` class="${classes}"` : '';
    const box = short(this.height + 1);
    return `<svg viewBox="-0.5 -0.5 ${box} ${box}" xmlns="http://www.w3.org/2000/svg"${root} ${accessibility}>${drawn.join('')}</svg>`;
  }
}

export default DottedGlobe;
