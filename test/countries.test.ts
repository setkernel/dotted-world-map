// The `countries` and `region` options: which dots a map has, and the region
// and the size of its image (setkernel/dotted-map-next#32).
import { describe, expect, it } from 'vitest';
import DottedMap, { getMapJSON } from '../src/with-countries.js';
import type { Region, Settings } from '../src/with-countries.js';

const GRIDS = ['vertical', 'diagonal'] as const;

const positions = (settings: Settings) =>
  new DottedMap(settings).getPoints().map(({ x, y }) => `${x};${y}`);

// Spain and Portugal are all the land in this region; France is north of it.
const IBERIA: Region = { lat: { min: 36, max: 42 }, lng: { min: -9, max: -1 } };
// A part of the South Pacific where the map data has no land.
const PACIFIC: Region = {
  lat: { min: -40, max: -20 },
  lng: { min: -130, max: -100 },
};
// A square in degrees around 0,0: 80° of longitude wide. On Web Mercator its
// 80° of latitude are as tall as 87.42° of longitude, so the image is 0.915
// times as wide as it is tall.
const SQUARE: Region = {
  lat: { min: -40, max: 40 },
  lng: { min: -40, max: 40 },
};

describe.each(GRIDS)('countries on the %s grid', (grid) => {
  const iberia: Settings = { height: 12, region: IBERIA, grid };

  it('keeps the dots that are inside a listed country, and no other', () => {
    const all = positions(iberia);
    const spain = positions({ ...iberia, countries: ['ESP'] });
    const portugal = positions({ ...iberia, countries: ['PRT'] });
    const both = positions({ ...iberia, countries: ['ESP', 'PRT'] });

    expect(spain.length).toBeGreaterThan(portugal.length);
    expect(portugal.length).toBeGreaterThan(0);
    expect(spain.filter((dot) => portugal.includes(dot))).toEqual([]);
    expect([...both].sort()).toEqual([...spain, ...portugal].sort());
    expect(both).toEqual(all);

    // A country outside the region leaves the map empty.
    expect(positions({ ...iberia, countries: ['FRA'] })).toEqual([]);
  });

  it('gives the same dots whatever the order of the list', () => {
    const settings: Settings = { height: 12, grid };
    const dots = positions({ ...settings, countries: ['FRA', 'ESP'] });
    expect(dots.length).toBeGreaterThan(0);
    expect(positions({ ...settings, countries: ['ESP', 'FRA'] })).toEqual(dots);
  });

  it('an empty list is the whole world', () => {
    const world = new DottedMap({ height: 12, grid });
    const empty = new DottedMap({ height: 12, grid, countries: [] });
    expect(empty.image).toEqual(world.image);
    expect(empty.getPoints()).toEqual(world.getPoints());
    expect(empty.getPoints().length).toBeGreaterThan(100);
  });
});

describe('countries and the region of the image', () => {
  const regionOf = (settings: Settings) => new DottedMap(settings).image.region;

  it('fits the region to the box around the country', () => {
    // Metropolitan France, Corsica included.
    const region = regionOf({ height: 12, countries: ['FRA'] });
    expect(region.lat.min).toBeCloseTo(41.38, 2);
    expect(region.lat.max).toBeCloseTo(51.15, 2);
    expect(region.lng.min).toBeCloseTo(-4.59, 2);
    expect(region.lng.max).toBeCloseTo(9.56, 2);
  });

  it('fits the region to the box around every listed country', () => {
    const france = regionOf({ height: 12, countries: ['FRA'] });
    const spain = regionOf({ height: 12, countries: ['ESP'] });
    expect(spain.lat.min).toBeLessThan(france.lat.min);
    expect(spain.lng.max).toBeLessThan(france.lng.max);

    expect(regionOf({ height: 12, countries: ['FRA', 'ESP'] })).toEqual({
      lat: { min: spain.lat.min, max: france.lat.max },
      lng: { min: spain.lng.min, max: france.lng.max },
    });
  });

  it('keeps a region that is given with the countries', () => {
    expect(
      regionOf({ height: 12, countries: ['ESP'], region: IBERIA }),
    ).toEqual(IBERIA);
  });

  it.each<[string, (settings: Settings) => unknown]>([
    ['new DottedMap', (settings) => new DottedMap(settings)],
    ['getMapJSON', getMapJSON],
  ])('%s names every code that is not in the map data', (_name, build) => {
    expect(() =>
      build({ height: 12, countries: ['FRA', 'XX', 'ESP', 'YY'] }),
    ).toThrow(/^Invalid country codes: XX, YY$/);
  });
});

describe('region', () => {
  it('is the world from 56° S to 71° N when no region or country is given', () => {
    expect(new DottedMap({ height: 12 }).image.region).toEqual({
      lat: { min: -56, max: 71 },
      lng: { min: -179, max: 179 },
    });
  });

  it('gives the image its proportions: the size that is not given follows from the other', () => {
    const byHeight = new DottedMap({ height: 40, region: SQUARE }).image;
    expect(byHeight).toEqual({ region: SQUARE, width: 37, height: 40 });

    const byWidth = new DottedMap({ width: 37, region: SQUARE }).image;
    expect(byWidth).toEqual({ region: SQUARE, width: 37, height: 40 });

    // Both given: both kept, whatever the proportions of the region.
    const both = new DottedMap({ height: 20, width: 30, region: SQUARE }).image;
    expect(both).toEqual({ region: SQUARE, width: 30, height: 20 });
  });

  it('puts its north-west corner at 0,0 and its south-east corner at the width and height', () => {
    const map = new DottedMap({
      height: 20,
      width: 30,
      region: SQUARE,
      grid: 'vertical',
    });
    expect(map.getPin({ lat: 40, lng: -40 })).toMatchObject({ x: 0, y: 0 });
    expect(map.getPin({ lat: 0, lng: 0 })).toMatchObject({ x: 15, y: 10 });
    expect(map.getPin({ lat: -40, lng: 40 })).toMatchObject({ x: 30, y: 20 });
  });

  it.each(GRIDS)('leaves a %s map of open sea without a dot', (grid) => {
    const map = new DottedMap({ height: 12, region: PACIFIC, grid });
    expect(map.getPoints()).toEqual([]);
    expect(map.getSVG({})).not.toMatch(/<circle|<polygon|<path/);
  });

  const lat = { min: 0, max: 1 };
  const lng = { min: 0, max: 1 };
  describe.each<[string, (settings: Settings) => unknown]>([
    ['new DottedMap', (settings) => new DottedMap(settings)],
    ['getMapJSON', getMapJSON],
  ])('%s refuses a region', (_name, build) => {
    it.each<[string, unknown, string]>([
      ['with no lng', { lat }, 'Region must have lat and lng properties'],
      ['with no lat', { lng }, 'Region must have lat and lng properties'],
      ['that is a string', 'europe', 'Region must have lat and lng properties'],
      [
        'with a coordinate that is a string',
        { lat: { min: 0, max: '1' }, lng },
        'Region coordinates must be numbers',
      ],
      [
        'with a coordinate left out',
        { lat, lng: { max: 1 } },
        'Region coordinates must be numbers',
      ],
      [
        'whose lat.min is above lat.max',
        { lat: { min: 1, max: 0 }, lng },
        'Region min values must be less than max values',
      ],
      [
        'whose lng.min is lng.max',
        { lat, lng: { min: 1, max: 1 } },
        'Region min values must be less than max values',
      ],
    ])('%s', (_case, region, message) => {
      expect(() => build({ height: 12, region: region as Region })).toThrow(
        message,
      );
    });
  });
});

// Russia's far east (Chukotka) and part of Fiji lie east of the 180th
// meridian, west of 180° the rest: their box crosses it (#198).
describe('countries that cross the 180th meridian', () => {
  const span = ({ lng }: Region) =>
    (lng.max < lng.min ? lng.max + 360 : lng.max) - lng.min;

  it('have the smallest box that holds them, through 180°', () => {
    const russia = new DottedMap({ countries: ['RUS'], height: 40 }).image
      .region;
    // East from Kaliningrad, about 19.7°E, through 180° to Chukotka, 169.9°W.
    expect(russia.lng.min).toBeCloseTo(19.66, 1);
    expect(russia.lng.max).toBeCloseTo(-169.9, 1);
    expect(span(russia)).toBeCloseTo(170.44, 1);

    const fiji = new DottedMap({ countries: ['FJI'], height: 40 }).image.region;
    expect(fiji.lng.min).toBeGreaterThan(fiji.lng.max);
    expect(span(fiji)).toBeLessThan(10);
  });

  it('keeps the plain box of countries that do not cross it', () => {
    const region = new DottedMap({ countries: ['FRA', 'USA'], height: 40 })
      .image.region;
    expect(region.lng.min).toBeCloseTo(-171.79, 2);
    expect(region.lng.max).toBeCloseTo(9.56, 2);
  });

  it.each(GRIDS)('draws a compact grid on the %s grid', (grid) => {
    const ystep = grid === 'diagonal' ? Math.sqrt(3) / 2 : 1;
    for (const country of ['FRA', 'USA', 'RUS', 'FJI']) {
      const map = new DottedMap({ countries: [country], height: 40, grid });
      const cells = Math.ceil(map.image.width) * Math.ceil(40 / ystep);
      // Before #198, Russia was 141 columns wide and Fiji 6069, at 0.21 and
      // 0.002 dots a cell. The United States has 0.2.
      expect(map.image.width).toBeLessThan(70);
      expect(map.getPoints().length / cells).toBeGreaterThan(0.15);
    }
  });

  it('draws Chukotka next to the rest of Russia', () => {
    const russia = new DottedMap({ countries: ['RUS'], height: 40 });
    const { width } = russia.image;
    // Anadyr, west of 180°, and Uelen, east of it, at the map's east end.
    const anadyr = russia.getPin({ lat: 64.73, lng: 177.5 })!;
    const uelen = russia.getPin({ lat: 66.16, lng: -169.84 })!;
    expect(anadyr.x).toBeGreaterThan(width - 10);
    expect(uelen.x).toBeGreaterThan(anadyr.x);
    // Uelen is near Russia's east end: on the last column.
    expect(uelen.x).toBeLessThanOrEqual(width + 0.5);
    // Its cell's centre is given back between -180 and 180, a column
    // (2.5° here) or less from it.
    expect(Math.abs(uelen.lng + 169.84)).toBeLessThan(2.6);
    const xs = russia.getPoints().map(({ x }) => x);
    expect(Math.max(...xs)).toBeGreaterThan(width - 2);
  });

  it.each([
    ['east from 170°E to 170°W', { min: 170, max: -170 }],
    ['east from 180 to 179.5°W', { min: 180, max: -179.5 }],
  ])('takes a region that runs %s', (_name, lng) => {
    const region = { lat: { min: -20, max: -15 }, lng };
    expect(new DottedMap({ height: 10, region }).image.region).toEqual(region);
  });

  it('refuses a region from 180 to -180, which has no width', () => {
    const region = {
      lat: { min: -20, max: -15 },
      lng: { min: 180, max: -180 },
    };
    expect(() => new DottedMap({ height: 10, region })).toThrow(
      'Region min values must be less than max values',
    );
  });
});

// Every code that 2.0.1 accepts, before the outlines were rebuilt from
// Natural Earth (#251): a new edition of the data must keep each of them.
const CODES_2_0_1 =
  'AFG AGO ALB ARE ARG ARM ATA ATF AUS AUT AZE BDI BEL BEN BFA BGD BGR BHS ' +
  'BIH BLR BLZ BMU BOL BRA BRN BTN BWA CAF CAN CHE CHL CHN CIV CMR COD COG ' +
  'COL CRI CUB CYN CYP CZE DEU DJI DNK DOM DZA ECU EGY ERI ESP EST ETH FIN ' +
  'FJI FLK FRA GAB GBR GEO GHA GIN GMB GNB GNQ GRC GRL GTM GUF GUY HND HRV ' +
  'HTI HUN IDN IND IRL IRN IRQ ISL ISR ITA JAM JOR JPN KAZ KEN KGZ KHM KOR ' +
  'CS-KM KWT LAO LBN LBR LBY LKA LSO LTU LUX LVA MAR MDA MDG MEX MKD MLI MLT ' +
  'MMR MNE MNG MOZ MRT MWI MYS NAM NCL NER NGA NIC NLD NOR NPL NZL OMN PAK ' +
  'PAN PER PHL PNG POL PRI PRK PRT PRY QAT ROU RUS RWA ESH SAU SDN SSD SEN ' +
  'SLB SLE SLV SOL SOM SRB SUR SVK SVN SWE SWZ SYR TCD TGO THA TJK TKM TLS ' +
  'TTO TUN TUR TWN TZA UGA UKR URY USA UZB VEN VNM VUT PSE YEM ZAF ZMB ZWE';

describe('the codes of 2.0.1', () => {
  it.each(CODES_2_0_1.split(' '))('draws %s on its own', (code) => {
    const map = new DottedMap({ height: 20, countries: [code] });
    expect(map.getPoints().length).toBeGreaterThan(0);
    expect(map.getSVG()).toContain(`<g data-country="${code}">`);
    // A map is as wide as its country. Antarctica alone goes round the
    // Earth: a ring of another country that ran from 180° to -180° would
    // make its map as wide as the world too.
    const { lng } = map.image.region;
    const width = (lng.max - lng.min + 360) % 360 || 360;
    expect(width).toBeLessThan(code === 'ATA' ? 361 : 180);
  });
});
