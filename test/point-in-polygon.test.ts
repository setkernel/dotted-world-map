// The point-in-polygon test that replaced @turf/boolean-point-in-polygon
// (#215). It gives Turf's answers at its defaults: a hole is outside, and a
// point on any edge or vertex, of the outer ring or of a hole, is inside.
import { describe, expect, it } from 'vitest';
import inside from '../src/point-in-polygon.js';

// A 10 by 10 square with a 3 by 3 hole.
const square = {
  coordinates: [
    [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ],
    [
      [3, 3],
      [3, 6],
      [6, 6],
      [6, 3],
      [3, 3],
    ],
  ],
};

describe('inside', () => {
  it('finds a point in the polygon and not in its hole or outside', () => {
    expect(inside([1, 1], square)).toBe(true);
    expect(inside([8, 5], square)).toBe(true);
    expect(inside([4.5, 4.5], square)).toBe(false);
    expect(inside([-1, 5], square)).toBe(false);
    expect(inside([11, 5], square)).toBe(false);
    expect(inside([5, 12], square)).toBe(false);
  });

  it('counts a point on an edge or a vertex as inside, holes too', () => {
    for (const point of [
      [0, 0],
      [10, 10],
      [5, 0],
      [0, 5],
      [10, 7.25],
      [3, 3],
      [6, 4.5],
      [4.5, 6],
    ]) {
      expect(inside(point, square), `${point}`).toBe(true);
    }
  });

  it('crosses a ring at a vertex once', () => {
    // On the line of the diamond's left and right vertices.
    const diamond = {
      coordinates: [
        [
          [0, -1],
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ],
      ],
    };
    expect(inside([0, 0], diamond)).toBe(true);
    expect(inside([-2, 0], diamond)).toBe(false);
    expect(inside([2, 0], diamond)).toBe(false);
  });

  it('leaves a point out of the bbox, without testing the rings', () => {
    expect(inside([1, 1], { ...square, bbox: [2, 2, 10, 10] })).toBe(false);
    expect(inside([1, 1], { ...square, bbox: [0, 0, 10, 10] })).toBe(true);
  });

  it('tells a point a rounding error off an edge from one on it', () => {
    // Points next to the edge from (0, 0) to (0.7, 0.3), where the cross
    // product of the floating-point values rounds to 0: the exact sign says
    // which side each is on, as Turf found.
    const triangle = {
      coordinates: [
        [
          [0, 0],
          [0.7, 0.3],
          [0, 1],
          [0, 0],
        ],
      ],
    };
    expect(inside([0.000007, 0.0000029999999999999997], triangle)).toBe(false);
    expect(inside([0.000014, 0.000006], triangle)).toBe(true);
  });
});
