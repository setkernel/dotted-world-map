// The README quotes the gzipped bundle sizes of docs/numbers.md, which
// scripts/measure.mjs writes. Each quote must equal its row there, so a new
// measurement that moves a size fails here until the README is updated
// (setkernel/dotted-world-map#222).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const NUMBERS = read('docs/numbers.md');
const README = read('README.md');

// The gzip cell of the row of "What a consumer's bundle pays" whose first
// cell starts with `bundle`.
const gzipOf = (bundle: string): number => {
  const row = NUMBERS.split('\n').find((line) =>
    line.startsWith(`| ${bundle}`),
  );
  if (!row) throw new Error(`docs/numbers.md has no row ${bundle}`);
  const [, , gzip] = row.slice(1, -1).split('|');
  return Number(gzip.trim());
};
const MAIN = gzipOf('`index.mjs` and its dependencies');
const LIGHT = gzipOf(
  '`without-countries`, its dependencies and a precomputed world map at height 60',
);

// Every match of `pattern` in `text`, as numbers: one per capture group.
const quoted = (text: string, pattern: RegExp): number[][] => {
  const found = [...text.matchAll(pattern)].map((m) =>
    m.slice(1).map((n) => Number(n.replace(/,|%2C/g, ''))),
  );
  expect(found, `no match for ${pattern}`).not.toEqual([]);
  return found;
};

describe('the README quotes the bundle sizes of docs/numbers.md', () => {
  it('reads both sizes from docs/numbers.md', () => {
    expect(MAIN).toBeGreaterThan(0);
    expect(LIGHT).toBeGreaterThan(0);
  });

  it('the badge gives the main entry', () => {
    expect(quoted(README, /Bundle size: ([\d,]+) B gzipped/g)).toEqual([
      [MAIN],
    ]);
    expect(quoted(README, /gzipped-([\d%C]+)%20B-/g)).toEqual([[MAIN]]);
  });

  it('the light entry section gives both', () => {
    expect(
      quoted(
        README,
        /it is ([\d,]+) bytes gzipped, against ([\d,]+) bytes for the main entry/g,
      ),
    ).toEqual([[LIGHT, MAIN]]);
  });

  it('the comparison table gives both', () => {
    expect(
      quoted(README, /\| Bundle size, main entry \| ([\d,]+) B \|/g),
    ).toEqual([[MAIN]]);
    expect(
      quoted(
        README,
        /\| Bundle size, light entry with a precomputed world map \| ([\d,]+) B \|/g,
      ),
    ).toEqual([[LIGHT]]);
  });

  it('"How big is it?" gives both', () => {
    expect(
      quoted(
        README,
        /main entry with its dependencies is ([\d,]+) bytes gzipped[^\n]*precomputed world map is ([\d,]+) bytes/g,
      ),
    ).toEqual([[MAIN, LIGHT]]);
  });
});
