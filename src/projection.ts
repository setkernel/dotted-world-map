// Spherical Web Mercator (EPSG:3857), the projection the grid is laid out in.
// The operations and their order are those of the projection library that 1.x
// called, so a dot or a pin is where 1.x put it, to the last bit.

import type { Region } from './without-countries';

/** The radius of the sphere in metres: the WGS84 semi-major axis. */
const RADIUS = 6378137;
const RADIANS = Math.PI / 180;
const DEGREES = 180 / Math.PI;

// A longitude further than this from Greenwich, in radians, is given from the
// other side of the 180th meridian. The limit is a little above π, so that a
// rounding error on the meridian itself does not turn 180 into -180.
const WRAP_LIMIT = 3.14159265359;

/** `lng` and `lat` in degrees to Web Mercator `[x, y]` in metres. */
export const toMercator = (lng: number, lat: number): [number, number] => [
  // `0 +` turns the -0 of `lng: -0` into 0, and with it the `x` of the pin.
  0 + RADIUS * (lng * RADIANS),
  RADIUS * Math.log(Math.tan(Math.PI / 4 + 0.5 * (lat * RADIANS))),
];

/** Web Mercator `x` and `y` in metres to `[lng, lat]` in degrees. */
export const fromMercator = (x: number, y: number): [number, number] => {
  let lng = x / RADIUS;
  if (Math.abs(lng) > WRAP_LIMIT) lng -= Math.sign(lng) * 2 * Math.PI;
  const lat = Math.PI / 2 - 2 * Math.atan(Math.exp(-y / RADIUS));
  return [lng * DEGREES, lat * DEGREES];
};

/**
 * The east edge of a region's longitudes on an unbroken line: `lng.max`, or
 * `lng.max + 360` for a region that crosses the 180th meridian, which is
 * written with `lng.min > lng.max` and runs east from `lng.min`, through 180°,
 * to `lng.max`.
 */
export const eastOf = ({ lng }: Region): number =>
  lng.max < lng.min ? lng.max + 360 : lng.max;

/**
 * `lng` on the region's unbroken line: on a region that crosses the 180th
 * meridian, `lng + 360` when that is nearer the region's middle, so that a
 * place just west of 180° is next to one just east of it. Any other region
 * takes `lng` as it is.
 */
export const onSpan = (lng: number, region: Region): number => {
  const east = eastOf(region);
  return east !== region.lng.max && lng < (region.lng.min + east) / 2 - 180
    ? lng + 360
    : lng;
};
