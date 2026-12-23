// Whether a point is in a GeoJSON Polygon, holes left out, with a point on an
// edge or a vertex of any ring counted as inside. It gives the answers of
// Turf's booleanPointInPolygon 7.4 at its defaults, which the package used to
// depend on: the same bounding-box test, the same crossing count as
// point-in-polygon-hao and an exact sign for the cross product, as
// robust-predicates gives, so that a point on an edge is found on it even
// when the product does not round to zero.

/** A GeoJSON Polygon: rings of `[lng, lat]`, each closed, the outer first. */
export interface InsidePolygon {
  coordinates: number[][][];
  /** West, south, east, north: a point out of it is outside, untested. */
  bbox?: readonly number[];
}

// 2^27 + 1, to split a double into two halves of 26 bits (Veltkamp).
const SPLITTER = 134217729;
// Shewchuk's first error bound for a 2x2 determinant: (3 + 16ε)ε, ε = 2^-53.
const ERROR_BOUND = (3 + 16 * 2 ** -53) * 2 ** -53;

// `a * b` as `[x, y]` with `x + y` exactly the product (Dekker).
const twoProduct = (a: number, b: number): [number, number] => {
  const x = a * b;
  let c = SPLITTER * a;
  const ahi = c - (c - a);
  const alo = a - ahi;
  c = SPLITTER * b;
  const bhi = c - (c - b);
  const blo = b - bhi;
  const y = alo * blo - (x - ahi * bhi - alo * bhi - ahi * blo);
  return [x, y];
};

// `a + b` as `[x, y]` with `x + y` exactly the sum (Knuth).
const twoSum = (a: number, b: number): [number, number] => {
  const x = a + b;
  const bv = x - a;
  const av = x - bv;
  return [x, a - av + (b - bv)];
};

// The sign of `a * b - c * d`, exactly: -1, 0 or 1.
const signOfDifference = (a: number, b: number, c: number, d: number) => {
  const left = a * b;
  const right = c * d;
  const det = left - right;
  if (Math.abs(det) > ERROR_BOUND * (Math.abs(left) + Math.abs(right))) {
    return Math.sign(det);
  }
  // `left - right` as an expansion of four parts that do not overlap, the
  // largest last (Shewchuk's Two_Two_Diff): its sign is its largest part's.
  const [l1, l0] = twoProduct(a, b);
  const [r1, r0] = twoProduct(c, d);
  const [i, x0] = twoSum(l0, -r0);
  const [j, k] = twoSum(l1, i);
  const [m, x1] = twoSum(k, -r1);
  const [x3, x2] = twoSum(j, m);
  return Math.sign(x3) || Math.sign(x2) || Math.sign(x1) || Math.sign(x0);
};

const inside = (point: readonly number[], polygon: InsidePolygon): boolean => {
  const [x, y] = point;
  const { bbox } = polygon;
  if (bbox && !(bbox[0] <= x && bbox[1] <= y && bbox[2] >= x && bbox[3] >= y)) {
    return false;
  }
  // Crossings of the ray from the point towards +x, over every ring: a hole
  // is inside the outer ring, so a point in it crosses an even number.
  let crossings = 0;
  for (const ring of polygon.coordinates) {
    let u1 = ring[0][0] - x;
    let v1 = ring[0][1] - y;
    for (let index = 1; index < ring.length; index += 1) {
      const u2 = ring[index][0] - x;
      const v2 = ring[index][1] - y;
      if (v1 === 0 && v2 === 0) {
        // A horizontal edge on the point's line: on it, or not crossed.
        if ((u2 <= 0 && u1 >= 0) || (u1 <= 0 && u2 >= 0)) return true;
      } else if ((v2 >= 0 && v1 <= 0) || (v2 <= 0 && v1 >= 0)) {
        const side = signOfDifference(u2, v1, u1, v2);
        if (side === 0) return true;
        if (
          (side > 0 && v2 > 0 && v1 <= 0) ||
          (side < 0 && v2 <= 0 && v1 > 0)
        ) {
          crossings += 1;
        }
      }
      u1 = u2;
      v1 = v2;
    }
  }
  return crossings % 2 === 1;
};

export default inside;
