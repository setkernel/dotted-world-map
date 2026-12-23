// The site build's check that a page with a download names the source of the
// map data (#251). scripts/build-site.mjs runs it on every built page and
// fails the build on a page that misses the line.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DATA_CREDIT, missingCredit } from '../scripts/data-credit.js';

// A country page's download section, as scripts/build-site.mjs writes it.
const countryPage = (credit: string) =>
  [
    '<h2 id="download">Download</h2>',
    '<ul class="files">',
    '<li><a class="light" href="dotted-map-france-circle-light.svg" download><img src="dotted-map-france-circle-light.svg" alt="" />Circles, for a light background, 9,000 bytes</a></li>',
    '</ul>',
    credit,
  ].join('\n');

describe('the map data line', () => {
  it('passes a country page with a download and the line', () => {
    expect(
      missingCredit(countryPage(`<p class="licence">${DATA_CREDIT}.</p>`)),
    ).toBeUndefined();
  });

  it('fails a country page with a download and no line', () => {
    expect(missingCredit(countryPage('<p class="licence">Free.</p>'))).toBe(
      `offers a download without "${DATA_CREDIT}"`,
    );
  });

  it('passes a page with no download', () => {
    expect(missingCredit('<h1>Pins</h1><a href="/">Home</a>')).toBeUndefined();
  });

  it('is on the home page, under its Download SVG button', () => {
    const home = readFileSync(
      new URL('../site/index.html', import.meta.url),
      'utf8',
    );
    expect(missingCredit(home)).toBeUndefined();
    const button = home.indexOf('id="download"');
    expect(button).toBeGreaterThan(0);
    expect(home.indexOf(DATA_CREDIT, button)).toBeGreaterThan(button);
    // Without the line, the home page fails.
    expect(missingCredit(home.split(DATA_CREDIT).join(''))).toBeDefined();
  });
});
