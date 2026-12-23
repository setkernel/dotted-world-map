// The line that names the source of the map data under each download
// (setkernel/dotted-world-map#251): scripts/build-site.mjs writes it on the
// country pages and in llms.txt, and fails when a built page offers a download
// without it. site/index.html and README.md carry the same words.
export const DATA_CREDIT = 'Map data: Natural Earth, public domain';

// A link or a button that downloads a file.
const DOWNLOAD = /<(?:a|button)\b[^>]*?\s(?:download(?=[\s=>])|id="download")/;

/** Why a built page fails, or `undefined` when it passes. */
export const missingCredit = (html: string): string | undefined =>
  DOWNLOAD.test(html) && !html.includes(DATA_CREDIT)
    ? `offers a download without "${DATA_CREDIT}"`
    : undefined;
