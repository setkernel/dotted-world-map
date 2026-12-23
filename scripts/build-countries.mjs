// Writes src/countries.geo.json, the map data, from Natural Earth's Admin 0
// countries, which are in the public domain, as the world-atlas package
// carries them (TopoJSON, Natural Earth 4.1.0).
// Usage: node scripts/build-countries.mjs
// Output: src/countries.geo.json (generated; change this script, then re-run
// it). Running it again writes the same bytes.
//
// Each feature keeps the code and the name it had before, so every code the
// package accepts, and every country page's address, stays as it was. The
// shapes come from the 1:110m countries, except:
// - Bermuda and Malta, which the 1:110m data leaves out: from the 1:50m data.
// - French Guiana: Natural Earth draws it as part of France. Its polygon,
//   west of 30°W, is GUF here, and FRA is the rest, as before.
// Borders are Natural Earth's default view of disputed areas (docs/api.md).
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';

const require = createRequire(import.meta.url);
const OUT = new URL('../src/countries.geo.json', import.meta.url);
// 6 decimals of a degree: about 0.1 m, finer than src/countries.ts keeps.
const DECIMALS = 1e6;

// Each feature, in the order of the file: its code (an ISO 3166-1 alpha-3
// code, or -99 for the two that src/countries.ts names by name), its name, and
// its Natural Earth feature: an ISO 3166-1 numeric code, or Natural Earth's
// name for the three features that have none.
const COUNTRIES = [
  ['AFG', 'Afghanistan', '004'],
  ['AGO', 'Angola', '024'],
  ['ALB', 'Albania', '008'],
  ['ARE', 'United Arab Emirates', '784'],
  ['ARG', 'Argentina', '032'],
  ['ARM', 'Armenia', '051'],
  ['ATA', 'Antarctica', '010'],
  ['ATF', 'French Southern and Antarctic Lands', '260'],
  ['AUS', 'Australia', '036'],
  ['AUT', 'Austria', '040'],
  ['AZE', 'Azerbaijan', '031'],
  ['BDI', 'Burundi', '108'],
  ['BEL', 'Belgium', '056'],
  ['BEN', 'Benin', '204'],
  ['BFA', 'Burkina Faso', '854'],
  ['BGD', 'Bangladesh', '050'],
  ['BGR', 'Bulgaria', '100'],
  ['BHS', 'The Bahamas', '044'],
  ['BIH', 'Bosnia and Herzegovina', '070'],
  ['BLR', 'Belarus', '112'],
  ['BLZ', 'Belize', '084'],
  ['BMU', 'Bermuda', '060'],
  ['BOL', 'Bolivia', '068'],
  ['BRA', 'Brazil', '076'],
  ['BRN', 'Brunei', '096'],
  ['BTN', 'Bhutan', '064'],
  ['BWA', 'Botswana', '072'],
  ['CAF', 'Central African Republic', '140'],
  ['CAN', 'Canada', '124'],
  ['CHE', 'Switzerland', '756'],
  ['CHL', 'Chile', '152'],
  ['CHN', 'China', '156'],
  ['CIV', 'Ivory Coast', '384'],
  ['CMR', 'Cameroon', '120'],
  ['COD', 'Democratic Republic of the Congo', '180'],
  ['COG', 'Republic of the Congo', '178'],
  ['COL', 'Colombia', '170'],
  ['CRI', 'Costa Rica', '188'],
  ['CUB', 'Cuba', '192'],
  ['-99', 'Northern Cyprus', 'N. Cyprus'],
  ['CYP', 'Cyprus', '196'],
  ['CZE', 'Czech Republic', '203'],
  ['DEU', 'Germany', '276'],
  ['DJI', 'Djibouti', '262'],
  ['DNK', 'Denmark', '208'],
  ['DOM', 'Dominican Republic', '214'],
  ['DZA', 'Algeria', '012'],
  ['ECU', 'Ecuador', '218'],
  ['EGY', 'Egypt', '818'],
  ['ERI', 'Eritrea', '232'],
  ['ESP', 'Spain', '724'],
  ['EST', 'Estonia', '233'],
  ['ETH', 'Ethiopia', '231'],
  ['FIN', 'Finland', '246'],
  ['FJI', 'Fiji', '242'],
  ['FLK', 'Falkland Islands', '238'],
  ['FRA', 'France', '250'],
  ['GAB', 'Gabon', '266'],
  ['GBR', 'United Kingdom', '826'],
  ['GEO', 'Georgia', '268'],
  ['GHA', 'Ghana', '288'],
  ['GIN', 'Guinea', '324'],
  ['GMB', 'Gambia', '270'],
  ['GNB', 'Guinea Bissau', '624'],
  ['GNQ', 'Equatorial Guinea', '226'],
  ['GRC', 'Greece', '300'],
  ['GRL', 'Greenland', '304'],
  ['GTM', 'Guatemala', '320'],
  ['GUF', 'French Guiana', '250'],
  ['GUY', 'Guyana', '328'],
  ['HND', 'Honduras', '340'],
  ['HRV', 'Croatia', '191'],
  ['HTI', 'Haiti', '332'],
  ['HUN', 'Hungary', '348'],
  ['IDN', 'Indonesia', '360'],
  ['IND', 'India', '356'],
  ['IRL', 'Ireland', '372'],
  ['IRN', 'Iran', '364'],
  ['IRQ', 'Iraq', '368'],
  ['ISL', 'Iceland', '352'],
  ['ISR', 'Israel', '376'],
  ['ITA', 'Italy', '380'],
  ['JAM', 'Jamaica', '388'],
  ['JOR', 'Jordan', '400'],
  ['JPN', 'Japan', '392'],
  ['KAZ', 'Kazakhstan', '398'],
  ['KEN', 'Kenya', '404'],
  ['KGZ', 'Kyrgyzstan', '417'],
  ['KHM', 'Cambodia', '116'],
  ['KOR', 'South Korea', '410'],
  ['CS-KM', 'Kosovo', 'Kosovo'],
  ['KWT', 'Kuwait', '414'],
  ['LAO', 'Laos', '418'],
  ['LBN', 'Lebanon', '422'],
  ['LBR', 'Liberia', '430'],
  ['LBY', 'Libya', '434'],
  ['LKA', 'Sri Lanka', '144'],
  ['LSO', 'Lesotho', '426'],
  ['LTU', 'Lithuania', '440'],
  ['LUX', 'Luxembourg', '442'],
  ['LVA', 'Latvia', '428'],
  ['MAR', 'Morocco', '504'],
  ['MDA', 'Moldova', '498'],
  ['MDG', 'Madagascar', '450'],
  ['MEX', 'Mexico', '484'],
  ['MKD', 'Macedonia', '807'],
  ['MLI', 'Mali', '466'],
  ['MLT', 'Malta', '470'],
  ['MMR', 'Myanmar', '104'],
  ['MNE', 'Montenegro', '499'],
  ['MNG', 'Mongolia', '496'],
  ['MOZ', 'Mozambique', '508'],
  ['MRT', 'Mauritania', '478'],
  ['MWI', 'Malawi', '454'],
  ['MYS', 'Malaysia', '458'],
  ['NAM', 'Namibia', '516'],
  ['NCL', 'New Caledonia', '540'],
  ['NER', 'Niger', '562'],
  ['NGA', 'Nigeria', '566'],
  ['NIC', 'Nicaragua', '558'],
  ['NLD', 'Netherlands', '528'],
  ['NOR', 'Norway', '578'],
  ['NPL', 'Nepal', '524'],
  ['NZL', 'New Zealand', '554'],
  ['OMN', 'Oman', '512'],
  ['PAK', 'Pakistan', '586'],
  ['PAN', 'Panama', '591'],
  ['PER', 'Peru', '604'],
  ['PHL', 'Philippines', '608'],
  ['PNG', 'Papua New Guinea', '598'],
  ['POL', 'Poland', '616'],
  ['PRI', 'Puerto Rico', '630'],
  ['PRK', 'North Korea', '408'],
  ['PRT', 'Portugal', '620'],
  ['PRY', 'Paraguay', '600'],
  ['QAT', 'Qatar', '634'],
  ['ROU', 'Romania', '642'],
  ['RUS', 'Russia', '643'],
  ['RWA', 'Rwanda', '646'],
  ['ESH', 'Western Sahara', '732'],
  ['SAU', 'Saudi Arabia', '682'],
  ['SDN', 'Sudan', '729'],
  ['SSD', 'South Sudan', '728'],
  ['SEN', 'Senegal', '686'],
  ['SLB', 'Solomon Islands', '090'],
  ['SLE', 'Sierra Leone', '694'],
  ['SLV', 'El Salvador', '222'],
  ['-99', 'Somaliland', 'Somaliland'],
  ['SOM', 'Somalia', '706'],
  ['SRB', 'Republic of Serbia', '688'],
  ['SUR', 'Suriname', '740'],
  ['SVK', 'Slovakia', '703'],
  ['SVN', 'Slovenia', '705'],
  ['SWE', 'Sweden', '752'],
  ['SWZ', 'Swaziland', '748'],
  ['SYR', 'Syria', '760'],
  ['TCD', 'Chad', '148'],
  ['TGO', 'Togo', '768'],
  ['THA', 'Thailand', '764'],
  ['TJK', 'Tajikistan', '762'],
  ['TKM', 'Turkmenistan', '795'],
  ['TLS', 'East Timor', '626'],
  ['TTO', 'Trinidad and Tobago', '780'],
  ['TUN', 'Tunisia', '788'],
  ['TUR', 'Turkey', '792'],
  ['TWN', 'Taiwan', '158'],
  ['TZA', 'United Republic of Tanzania', '834'],
  ['UGA', 'Uganda', '800'],
  ['UKR', 'Ukraine', '804'],
  ['URY', 'Uruguay', '858'],
  ['USA', 'United States of America', '840'],
  ['UZB', 'Uzbekistan', '860'],
  ['VEN', 'Venezuela', '862'],
  ['VNM', 'Vietnam', '704'],
  ['VUT', 'Vanuatu', '548'],
  ['PSE', 'West Bank', '275'],
  ['YEM', 'Yemen', '887'],
  ['ZAF', 'South Africa', '710'],
  ['ZMB', 'Zambia', '894'],
  ['ZWE', 'Zimbabwe', '716'],
];
// The features the 1:110m data leaves out, taken from the 1:50m data.
const FROM_50M = new Set(['BMU', 'MLT']);
// French Guiana is the part of Natural Earth's France west of this longitude.
const GUIANA_EAST_OF = -30;

const load = (scale) => {
  const topology = require(`world-atlas/countries-${scale}.json`);
  // Some codes are on more than one feature of the 1:50m data (Australia and
  // its Ashmore and Cartier Islands): such a code is refused below.
  const byKey = new Map();
  for (const f of feature(topology, topology.objects.countries).features) {
    const key = f.id ?? f.properties.name;
    byKey.set(key, [...(byKey.get(key) ?? []), f]);
  }
  return byKey;
};
const sources = { '110m': load('110m'), '50m': load('50m') };

const polygonsOf = ({ geometry }) =>
  geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
const westOf = (polygon, lng) => polygon[0].every(([x]) => x < lng);
const round = (degrees) => Math.round(degrees * DECIMALS) / DECIMALS || 0;

// world-atlas joins the parts of a country that Natural Earth cuts at 180° of
// longitude, so a ring of Fiji or of Russia's Chukotka steps from 180 to -180.
// The package draws in plain longitude and latitude, where such a ring would
// cross the whole map: each one is cut at 180° again, into one ring on each
// side. A ring that goes once around the Earth (Antarctica's) holds a pole and
// is left as it is, as the data has always had it.
const cutAt180 = (polygon) => {
  const [outer] = polygon;
  let lng = outer[0][0];
  const unwrapped = outer.map(([x, y], i) => {
    const step = i ? x - outer[i - 1][0] : 0;
    lng += step > 180 ? step - 360 : step < -180 ? step + 360 : step;
    return [lng, y];
  });
  const crosses = unwrapped.some(([x]) => x < -180 || x > 180);
  const turns = Math.abs(unwrapped.at(-1)[0] - unwrapped[0][0]) > 180;
  if (!crosses || turns) return [polygon];
  if (polygon.length > 1) throw new Error('A ring with holes crosses 180°');
  // The ring moved by `shift` and clipped to -180..180 (Sutherland-Hodgman).
  const clip = (shift) => {
    let ring = unwrapped.slice(0, -1).map(([x, y]) => [x + shift, y]);
    for (const [edge, keep] of [
      [180, (x) => x <= 180],
      [-180, (x) => x >= -180],
    ]) {
      const out = [];
      ring.forEach((vertex, i) => {
        const last = ring.at(i - 1);
        if (keep(vertex[0]) !== keep(last[0])) {
          const t = (edge - last[0]) / (vertex[0] - last[0]);
          out.push([edge, last[1] + t * (vertex[1] - last[1])]);
        }
        if (keep(vertex[0])) out.push(vertex);
      });
      ring = out.filter(
        (v, i) => !out.length || v.join() !== out.at(i - 1).join(),
      );
    }
    return ring.length >= 3 ? [[[...ring, ring[0]]]] : [];
  };
  return [-360, 0, 360].flatMap(clip);
};

const used = new Set();
const lines = COUNTRIES.map(([code, name, key]) => {
  const scale = FROM_50M.has(code) ? '50m' : '110m';
  const found = sources[scale].get(key) ?? [];
  if (found.length !== 1) {
    throw new Error(`${code}: ${found.length} features ${key} in ${scale}`);
  }
  const [source] = found;
  if (scale === '110m') used.add(key);
  let polygons = polygonsOf(source);
  if (code === 'GUF') {
    polygons = polygons.filter((p) => westOf(p, GUIANA_EAST_OF));
  } else if (code === 'FRA') {
    polygons = polygons.filter((p) => !westOf(p, GUIANA_EAST_OF));
  }
  if (!polygons.length) throw new Error(`${code}: no polygon`);
  polygons = polygons
    .flatMap(cutAt180)
    .map((rings) =>
      rings.map((ring) => ring.map((vertex) => vertex.map(round))),
    );
  const geometry =
    polygons.length === 1
      ? { type: 'Polygon', coordinates: polygons[0] }
      : { type: 'MultiPolygon', coordinates: polygons };
  return JSON.stringify({
    type: 'Feature',
    id: code,
    properties: { name },
    geometry,
  });
});

// Every 1:110m country is in the file: a new edition of the data that adds one
// fails here, to be given a code above.
const unused = [...sources['110m'].keys()].filter((key) => !used.has(key));
if (unused.length) throw new Error(`Not in COUNTRIES: ${unused.join(', ')}`);

const text = `{"type":"FeatureCollection","features":[\n${lines.join(',\n')}\n]}\n`;
writeFileSync(OUT, text);
console.log(
  `wrote src/countries.geo.json: ${lines.length} countries, ${text.length} bytes`,
);
