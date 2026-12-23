// The README quotes the gzipped bundle sizes of docs/numbers.md, which
// scripts/measure.mjs writes. Each quote must equal its row there, so a new
// measurement that moves a size fails here until the README is updated
// (setkernel/dotted-world-map#222).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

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

// The release PR fails when a byte count of docs/numbers.md grows by more
// than 2% against main's (setkernel/dotted-world-map#173). Timings vary by
// machine, so they are printed and never fail it.
describe('measure.mjs --compare', () => {
  const dir = mkdtempSync(join(tmpdir(), 'numbers-compare-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const compare = (after: string) => {
    const file = join(dir, 'after.md');
    writeFileSync(file, after);
    const script = fileURLToPath(
      new URL('../scripts/measure.mjs', import.meta.url),
    );
    const before = fileURLToPath(
      new URL('../docs/numbers.md', import.meta.url),
    );
    return spawnSync(process.execPath, [script, '--compare', before, file], {
      encoding: 'utf8',
    });
  };
  // The committed row, so a release that changes the sizes keeps these tests.
  const [row, size] = NUMBERS.match(/^\| `globe\.mjs` \| (\d+) \|.*$/m)!;
  const bytes = Number(size);
  const most = Math.floor(bytes * 1.02);
  const grown = (to: number) =>
    NUMBERS.replace(row, row.replace(`| ${size} |`, `| ${to} |`));

  it('passes the report against itself', () => {
    const run = compare(NUMBERS);
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('no byte count grew over 2%');
  });

  it('passes a growth of 2% and fails one over it, naming the row', () => {
    expect(compare(grown(most)).status).toBe(0);
    const run = compare(grown(most + 1));
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      `Published entry files › \`globe.mjs\` › bytes: ${bytes} → ${most + 1} (+2.0%)`,
    );
  });

  it('fails on our column of the alternatives table, not on theirs', () => {
    const line = NUMBERS.split('\n').find((l) =>
      l.startsWith('| entry: gzip bytes |'),
    )!;
    const [, ours, ...theirs] = line.slice(1, -1).split('|');
    const theirsGrown = `| entry: gzip bytes |${ours}| ${theirs.map((c) => Number(c) * 2).join(' | ')} |`;
    expect(compare(NUMBERS.replace(line, theirsGrown)).status).toBe(0);
    const oursGrown = `| entry: gzip bytes | ${Number(ours) * 2} |${theirs.join('|')}|`;
    const run = compare(NUMBERS.replace(line, oursGrown));
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('entry: gzip bytes › ours');
  });

  it('prints timings and never fails on them', () => {
    const run = compare(NUMBERS.replace(/\| [\d.]+ ms \|/g, '| 999.0 ms |'));
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/timing, not compared: .* → 999\.0 ms/);
  });
});
