// What the WebGL globe and its SVG fallback share: the options, with cobe
// 2.1.0's names and defaults; the dots, on a spherical Fibonacci lattice of
// `mapSamples` points, kept where the land mask of `../land` has land; and the
// projection of a point to the canvas. The rotation and the sizes follow
// cobe's, so a cobe user's `phi`, `theta`, marker sizes and arc heights give
// the same picture.
import land from '../land';
import { numberReader } from '../outlines';

export type RGB = [number, number, number];

export interface Marker {
  /** `[latitude, longitude]`, in degrees. */
  location: [number, number];
  /** The radius is half of `size`, where the globe's radius is 0.8. */
  size: number;
  /** Default: `markerColor`. */
  color?: RGB;
  /** Names the CSS anchor `--cobe-{id}` and `--cobe-visible-{id}`. */
  id?: string;
}

export interface Arc {
  /** `[latitude, longitude]`, in degrees. */
  from: [number, number];
  to: [number, number];
  /** Default: `arcColor`. */
  color?: RGB;
  /** Names the CSS anchor `--cobe-arc-{id}` and `--cobe-visible-arc-{id}`. */
  id?: string;
  /**
   * How much of the arc is drawn, from 0 at `from` to 1 at `to` (default 1).
   * A number draws from the start; a [start, end] range draws a segment.
   */
  progress?: number | [number, number];
}

/**
 * cobe 2.1.0's options, each with cobe's default. Every option is optional
 * here; cobe's types require the first ones.
 */
export interface GlobeOptions {
  /** The width in CSS pixels. Default: the canvas width over `devicePixelRatio`. */
  width?: number;
  /** The height in CSS pixels. Default: the canvas height over `devicePixelRatio`. */
  height?: number;
  /** The rotation around the poles, in radians. Default: 0. */
  phi?: number;
  /** The tilt towards the viewer, in radians. Default: 0. */
  theta?: number;
  /** The number of dots on the whole sphere, land and sea. Default: 10000. */
  mapSamples?: number;
  /** How strongly a land dot is drawn. Default: 1. */
  mapBrightness?: number;
  /** How strongly a sea dot is drawn; 0 draws none. Default: 0. */
  mapBaseBrightness?: number;
  /** The globe's colour, red, green and blue from 0 to 1. Default: [1, 1, 1]. */
  baseColor?: RGB;
  /** Default: [1, 0.5, 0]. */
  markerColor?: RGB;
  /** The light around the globe and at its edge. Default: [1, 1, 1]. */
  glowColor?: RGB;
  markers?: Marker[];
  /** How fast dots fade towards the edge of the globe. Default: 1. */
  diffuse?: number;
  /** The canvas has `width × devicePixelRatio` pixels. Default: 1. */
  devicePixelRatio?: number;
  /** 0: dark dots on a light globe; 1: light dots on a dark globe. Default: 0. */
  dark?: number;
  /** Default: 1. */
  opacity?: number;
  /** Moves the globe by `[x, y]` CSS pixels, scaled with `scale`. Default: [0, 0]. */
  offset?: [number, number];
  /** Default: 1, where the globe's diameter is 80% of the height. */
  scale?: number;
  /**
   * Passed to `getContext`. `failIfMajorPerformanceCaveat` is true unless it
   * is given, so a browser that would draw WebGL in software gets the SVG
   * globe instead.
   */
  context?: WebGLContextAttributes;
  arcs?: Arc[];
  /** Default: [0.3, 0.6, 1]. */
  arcColor?: RGB;
  /** Default: 1. */
  arcWidth?: number;
  /** Default: 0.2. */
  arcHeight?: number;
  /** How far above the land the markers and arcs start. Default: 0.05. */
  markerElevation?: number;
  /** 0 is a globe, 1 a flat map; between, a blend of the two. Default: 0. */
  flatten?: number;
  /**
   * Called before each animation frame with an empty object: set the options
   * to change on it, such as `state.phi`. cobe 2.1.0 takes no `onRender` and
   * draws only on `update()`; cobe 1.x called it, as this does.
   */
  onRender?: (state: Partial<GlobeOptions>) => void;
}

/** The options of one frame, defaults filled in. */
export type Settings = Required<
  Omit<GlobeOptions, 'context' | 'onRender' | 'width' | 'height'>
> & { width: number; height: number };

const DEFAULTS: Omit<Settings, 'width' | 'height'> = {
  phi: 0,
  theta: 0,
  mapSamples: 10000,
  mapBrightness: 1,
  mapBaseBrightness: 0,
  baseColor: [1, 1, 1],
  markerColor: [1, 0.5, 0],
  glowColor: [1, 1, 1],
  markers: [],
  diffuse: 1,
  devicePixelRatio: 1,
  dark: 0,
  opacity: 1,
  offset: [0, 0],
  scale: 1,
  arcs: [],
  arcColor: [0.3, 0.6, 1],
  arcWidth: 1,
  arcHeight: 0.2,
  markerElevation: 0.05,
  flatten: 0,
};
// cobe reads these with `||` when the globe is made, so 0 means the default.
const ZERO_IS_DEFAULT = [
  'mapSamples',
  'mapBrightness',
  'diffuse',
  'devicePixelRatio',
  'scale',
] as const;

/** The first frame's settings: cobe's defaults, then the options. */
export const initialSettings = (
  options: GlobeOptions,
  width: number,
  height: number,
): Settings => {
  const settings = { ...DEFAULTS, width, height } as Settings;
  applySettings(settings, options);
  for (const key of ZERO_IS_DEFAULT) settings[key] ||= DEFAULTS[key];
  return settings;
};

// The checks of the options. Each throws a `TypeError` that names the option
// for a value of the wrong type, and a `RangeError` for a number out of its
// range, as `getSVG` of the other entries does: a wrong type would otherwise
// throw deep in the scene, or draw at NaN.
type Check = (name: string, value: unknown) => void;

const got = (value: unknown) =>
  typeof value === 'string'
    ? JSON.stringify(value)
    : typeof value === 'number'
      ? value
      : value === null
        ? 'null'
        : Array.isArray(value)
          ? 'an array'
          : typeof value;

const finite =
  (min = -Infinity, max = Infinity, rule = ''): Check =>
  (name, value) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError(`${name} must be a finite number, got ${got(value)}`);
    }
    if (value < min || value > max) {
      throw new RangeError(`${name} must be ${rule}, got ${value}`);
    }
  };
const anyNumber = finite();
const notNegative = finite(0, Infinity, '0 or more');

/**
 * `width` and `height`: a positive finite number. `getGlobeSVG` writes them
 * into the root's attributes as they are, where a string could add an
 * attribute, such as an `onload`.
 */
export const checkSize = (name: string, value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    const kind = typeof value === 'number' ? value : typeof value;
    throw new RangeError(
      `${name} must be a positive finite number, got ${kind}`,
    );
  }
  return value;
};

// An array of `checks.length` items, each checked by its own check.
const tuple =
  (rule: string, ...checks: Check[]): Check =>
  (name, value) => {
    if (!Array.isArray(value) || value.length !== checks.length) {
      throw new TypeError(`${name} must be ${rule}, got ${got(value)}`);
    }
    checks.forEach((check, i) => check(`${name}[${i}]`, value[i]));
  };
const rgb = tuple(
  'an array of 3 numbers, [red, green, blue]',
  anyNumber,
  anyNumber,
  anyNumber,
);
const place = tuple(
  'an array of 2 numbers, [latitude, longitude]',
  finite(-90, 90, 'between -90 and 90'),
  anyNumber,
);

const optional =
  (check: Check): Check =>
  (name, value) => {
    if (value !== undefined) check(name, value);
  };
const isObject = (name: string, value: unknown) => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(`${name} must be an object, got ${got(value)}`);
  }
};
const id = optional((name, value) => {
  if (typeof value !== 'string') {
    throw new TypeError(`${name} must be a string, got ${got(value)}`);
  }
});

// An array of objects, each field checked by its own check.
const list =
  (fields: Record<string, Check>): Check =>
  (name, value) => {
    if (!Array.isArray(value)) {
      throw new TypeError(`${name} must be an array, got ${got(value)}`);
    }
    for (let i = 0; i < value.length; i += 1) {
      const item: unknown = value[i];
      isObject(`${name}[${i}]`, item);
      for (const [field, check] of Object.entries(fields)) {
        check(
          `${name}[${i}].${field}`,
          (item as Record<string, unknown>)[field],
        );
      }
    }
  };

const progress: Check = (name, value) => {
  if (Array.isArray(value)) {
    tuple(
      'a number or an array of 2 numbers, [start, end]',
      anyNumber,
      anyNumber,
    )(name, value);
  } else {
    anyNumber(name, value);
  }
};

const CHECKS: Record<keyof Settings, Check> = {
  width: checkSize,
  height: checkSize,
  phi: anyNumber,
  theta: anyNumber,
  mapSamples: notNegative,
  mapBrightness: notNegative,
  mapBaseBrightness: notNegative,
  baseColor: rgb,
  markerColor: rgb,
  glowColor: rgb,
  markers: list({
    location: place,
    size: notNegative,
    color: optional(rgb),
    id,
  }),
  diffuse: notNegative,
  devicePixelRatio: notNegative,
  dark: anyNumber,
  opacity: finite(0, 1, 'between 0 and 1'),
  offset: tuple('an array of 2 numbers, [x, y]', anyNumber, anyNumber),
  scale: notNegative,
  arcs: list({
    from: place,
    to: place,
    color: optional(rgb),
    id,
    progress: optional(progress),
  }),
  arcColor: rgb,
  arcWidth: notNegative,
  arcHeight: anyNumber,
  markerElevation: anyNumber,
  flatten: anyNumber,
};

/**
 * Sets each option given, as cobe's `update()` does: null is not given. Each
 * option given is checked first, and an option that is wrong throws before
 * any is set.
 */
export const applySettings = (
  settings: Settings,
  state: Partial<GlobeOptions>,
): void => {
  isObject('options', state);
  const keys = (Object.keys(CHECKS) as (keyof Settings)[]).filter(
    (key) => state[key] != null,
  );
  for (const key of keys) CHECKS[key](key, state[key]);
  for (const key of keys) {
    (settings as Record<string, unknown>)[key] = state[key];
  }
};

// The globe's radius, where the canvas is 2 high: cobe's 0.8.
export const RADIUS = 0.8;
// A dot's radius on the unit sphere, as cobe draws it.
export const DOT = 0.008;

/** The unit vector of `[lat, lng]` in degrees, in cobe's axes. */
export const toVector = ([lat, lng]: [number, number]): RGB => {
  const phi = (lat * Math.PI) / 180;
  const lambda = (lng * Math.PI) / 180;
  return [
    Math.cos(phi) * Math.cos(lambda),
    Math.sin(phi),
    -Math.cos(phi) * Math.sin(lambda),
  ];
};

// The land mask: one byte for each half-degree cell, 1 for land. Decoded for
// the first globe, not when the module is imported.
let cells: Uint8Array | undefined;
const isLand = (lat: number, lng: number): boolean => {
  const { scale, rows } = land;
  const columns = 360 * scale;
  if (!cells) {
    cells = new Uint8Array(180 * scale * columns);
    const read = numberReader(rows);
    for (let row = 0; row < 180 * scale; row += 1) {
      let at = row * columns;
      for (let runs = read(), run = 0; run < runs; run += 1) {
        const length = read();
        if (run % 2) cells.fill(1, at, at + length);
        at += length;
      }
    }
  }
  const column = Math.min(columns - 1, Math.floor((lng + 180) * scale));
  const row = Math.min(180 * scale - 1, Math.floor((lat + 90) * scale));
  return cells[row * columns + column] === 1;
};

export interface Dots {
  /** x, y, z of each dot on the unit sphere: the land dots, then the sea's. */
  positions: Float32Array;
  /** How many of the dots, from the first, are on land. */
  land: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
// The last lattice, so a globe that keeps its `mapSamples` builds it once.
let lastDots: { samples: number; dots: Dots } | undefined;

/**
 * `samples` points spread evenly over the sphere (a Fibonacci lattice, as
 * cobe uses), land first. At most 1,000,000.
 */
export const getDots = (samples: number): Dots => {
  const count = Math.max(1, Math.min(1_000_000, Math.round(samples)));
  if (lastDots?.samples === count) return lastDots.dots;
  const landDots: number[] = [];
  const seaDots: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (2 * i + 1) / count;
    const lat = (Math.asin(y) * 180) / Math.PI;
    const lng = (((i * GOLDEN_ANGLE) % (2 * Math.PI)) * 180) / Math.PI - 180;
    (isLand(lat, lng) ? landDots : seaDots).push(...toVector([lat, lng]));
  }
  const dots = {
    positions: new Float32Array([...landDots, ...seaDots]),
    land: landDots.length / 3,
  };
  lastDots = { samples: count, dots };
  return dots;
};

/** A point as drawn: clip space, x right and y up, from -1 to 1. */
export interface Projected {
  x: number;
  y: number;
  /** Not hidden behind the globe. */
  visible: boolean;
  /** How much it faces the viewer: 1 at the centre, 0 at the edge. */
  facing: number;
}

export interface View {
  /** The canvas width over its height. */
  aspect: number;
  /** Globe units to clip space: `scale`. */
  zoom: number;
  /** `offset` in clip space. */
  shift: [number, number];
  /** Globe units per radian of the flat map, which fits the canvas. */
  flatScale: number;
  flatten: number;
  project: (point: RGB) => Projected;
}

/**
 * The projection of one frame. A point is a vector from the globe's centre,
 * the globe's radius being RADIUS: rotated by `phi` around the poles, tilted
 * by `theta`, then blended with its place on an equirectangular map centred
 * on the same longitude by `flatten`.
 */
export const getView = (settings: Settings): View => {
  const { width, height, phi, offset, scale } = settings;
  const flatten = Math.min(1, Math.max(0, settings.flatten));
  const theta = settings.theta * (1 - flatten);
  const aspect = width / height;
  const flatScale = Math.min(aspect, 2) / Math.PI;
  const shift: [number, number] = [
    (offset[0] * scale) / width,
    (-offset[1] * scale) / height,
  ];
  const [cp, sp, ct, st] = [
    Math.cos(phi),
    Math.sin(phi),
    Math.cos(theta),
    Math.sin(theta),
  ];
  const project = ([x, y, z]: RGB): Projected => {
    const x1 = cp * x + sp * z;
    const z1 = cp * z - sp * x;
    const gx = x1;
    const gy = ct * y - st * z1;
    const depth = st * y + ct * z1;
    const length = Math.hypot(x, y, z);
    const fx = Math.atan2(x1, z1) * flatScale;
    const fy = Math.asin(Math.max(-1, Math.min(1, y / length))) * flatScale;
    const px = gx + (fx - gx) * flatten;
    const py = gy + (fy - gy) * flatten;
    return {
      x: (px / aspect) * scale + shift[0],
      y: py * scale + shift[1],
      visible: flatten >= 0.5 || depth >= 0 || Math.hypot(gx, gy) >= RADIUS,
      facing: Math.max(0, depth / length) * (1 - flatten) + flatten,
    };
  };
  return { aspect, zoom: scale, shift, flatScale, flatten, project };
};

const scaled = (v: RGB, by: number): RGB => [v[0] * by, v[1] * by, v[2] * by];

/** Where a marker is drawn, at `markerElevation` above the globe. */
export const markerPoint = (settings: Settings, marker: Marker): RGB =>
  scaled(toVector(marker.location), RADIUS + settings.markerElevation);

/** The part of an arc that `progress` draws, from 0 to 1 along it. */
export const arcRange = ({ progress }: Arc): [number, number] =>
  Array.isArray(progress) ? progress : [0, progress ?? 1];

/**
 * The points of an arc, `steps + 1` of them along its drawn part: a
 * quadratic curve from `from` to `to`, raised by `arcHeight` at the middle,
 * as cobe draws it. None for two opposite points, whose middle has no way up.
 */
export const arcPoints = (settings: Settings, arc: Arc, steps = 32): RGB[] => {
  const from = toVector(arc.from);
  const to = toVector(arc.to);
  const sum: RGB = [from[0] + to[0], from[1] + to[1], from[2] + to[2]];
  const length = Math.hypot(...sum);
  if (length < 1e-3) return [];
  const end = RADIUS + settings.markerElevation;
  const control = scaled(sum, (end + settings.arcHeight) / length);
  const [start, stop] = arcRange(arc);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = start + ((stop - start) * i) / steps;
    const [a, b, c] = [(1 - t) * (1 - t) * end, 2 * (1 - t) * t, t * t * end];
    return [0, 1, 2].map(
      (k) => a * from[k] + b * control[k] + c * to[k],
    ) as RGB;
  });
};

/** The middle of the whole arc, where its CSS anchor goes. */
export const arcMiddle = (settings: Settings, arc: Arc): RGB | undefined =>
  arcPoints(settings, { ...arc, progress: [0.5, 0.5] }, 1)[0];

/**
 * The colour of a point of the globe, as cobe shades it: `strength` is how
 * strongly a dot is drawn there (0 for no dot), `facing` how much the point
 * faces the viewer.
 */
export const shade = (
  { baseColor, glowColor, dark }: Settings,
  strength: number,
  facing: number,
): RGB => {
  const light =
    (1 - strength) * Math.pow(facing, 0.4) * (1 - dark) + strength * dark + 0.1;
  const glow = Math.pow(1 - facing, 4);
  return [0, 1, 2].map(
    (k) => baseColor[k] * light + glowColor[k] * glow,
  ) as RGB;
};

/** A dot's strength at its centre: `weight` is 1 on land. */
export const dotStrength = (
  { mapBrightness, diffuse }: Settings,
  weight: number,
  facing: number,
): number => weight * Math.pow(facing, diffuse) * mapBrightness;

/** The light around the globe at `distance` from its centre, in radii. */
export const halo = (distance: number, flatten: number): number => {
  const outside = distance * distance - 1;
  if (outside <= 0) return 0;
  const t = Math.sqrt(0.2 / (outside * RADIUS * RADIUS));
  const x = Math.min(1, Math.max(0, (t / (t + 1) - 0.5) / 0.5));
  return x * x * (3 - 2 * x) * Math.max(1 - flatten, 0.01);
};
