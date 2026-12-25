# AGENTS.md

What anyone, person or coding agent, needs to know to work in **this** repository.
`CLAUDE.md` only points here. Org-wide rules (tracking work on the board, when to stop and ask,
secrets, branches and commits, the end-of-run report) come from setkernel's central agent setup
(https://github.com/setkernel/hq/blob/main/docs/repo-standard.md); don't repeat them here.

## What this repo is
`dotted-world-map`: a JavaScript library that draws the world, a region or any country
as an SVG of dots or hexagons, with pins. Published to npm.
It also has a dotted globe (`globe`, SVG, and `webgl`, WebGL), hover and click on a drawn map
(`interactive`) and drop-in `createMap` entries for svg-dotted-map users (`svg-dotted-map`,
`svg-dotted-map/countries`). See `README.md` for the API and `CHANGELOG.md` for history.

## Commands
```sh
# install:    npm ci                  (develop on Node 26, see .nvmrc; the package needs 22.12+; CI tests 22.x, 24.x and 26.x)
# dev:        npm run dev             (reruns tsup when src/ changes)
# format:     npm run format:check    (prettier on src/**/*.ts and the root *.ts/*.mts; npm run format to fix)
# lint:       npm run lint            (ESLint, eslint.config.mjs)
# typecheck:  npm run typecheck       (tsc --noEmit)
# test:       npm test                (Vitest, test/**/*.test.ts; test:all, test:enhanced and test:vitest are the same run)
# coverage:   npm run test:vitest:coverage   (fails below 95% statements, branches, functions or lines)
# build:      npm run build           (tsup: seven entries, index, without-countries, interactive, svg-dotted-map, svg-dotted-map-countries, globe and webgl, each as .js/.mjs and .d.ts/.d.mts)
# smoke:      npm run smoke           (packs the package, runs publint on the tarball, installs it in a temp project, imports and requires every entry, checks the types)
# size:       npm run size            (after build: fails when a built file's gzip grows over 10% past size-baseline.json)
# numbers:    node scripts/measure.mjs   (after build: writes docs/numbers.md, the only numbers the README and site quote; needs the npm registry)
# site:       npm run site            (after build: builds the site into _site/)
```
CI (`.github/workflows/ci.yml`) runs, on Node 22, 24 and 26: `npm ci`, format:check, lint,
typecheck, test:vitest:coverage, build, smoke and size. `dependencies.yml` runs `npm audit`
weekly.

## Deploy
No app deploy; this is an npm package. Releases are automatic, through
"Release & Publish Package" (`.github/workflows/release-and-publish.yml`, on each push to main).
release-please (`release-please-config.json`, `.release-please-manifest.json`) keeps one release PR
with the version bump and the `CHANGELOG.md` entry from the conventional commits; the release
workflow measures `docs/numbers.md` on it and starts CI there. Merging it tags `vX.Y.Z`, creates
the GitHub release and publishes that tag to npm (npmjs.org only) in the `npm` environment.
npm uses trusted publishing (OIDC), so there are no publish secrets (and nothing in Infisical).
Never `npm publish` by hand. See `.github/WORKFLOWS.md`.

## Layout
- `src/`: library source in TypeScript; the published types are generated from it. The seven
  entries of `tsup.config.ts`: `with-countries.ts` (the main entry, built as `index`),
  `without-countries.ts` (the light one), `interactive.ts` (hover, focus and click on a drawn map),
  `svg-dotted-map.ts` and `svg-dotted-map-countries.ts` (svg-dotted-map's `createMap`, both on
  `create-map.ts`), `globe/` (`index.ts`, the SVG globe, and `spin.ts`) and `webgl/` (`index.ts`,
  cobe's `createGlobe`, with `gl.ts`, `scene.ts`, `anchors.ts` and `svg.ts`). Shared modules:
  `projection.ts` (the Web Mercator maths), `projections.ts` (dotted-map's ten projections),
  `countries.ts` (the encoder for the outlines), `outlines.ts` (decodes them for the entries that
  test points), `land.ts` (the land mask of `svg-dotted-map`) and `countries.geo.json` (the map
  data). `tsup.config.ts` swaps `countries.ts` and `land.ts` for their encoded values at build time.
- `test/`: Vitest tests (`*.test.ts`) and `__snapshots__/`.
- `scripts/`: `smoke-pack.mjs`, `check-size.mjs`, `measure.mjs` (writes `docs/numbers.md`),
  `render-gallery.mjs` (writes `images/`), `render-candidates.mjs` (writes `docs/design/renders/`),
  `build-site.mjs`; `fonts/` holds the pinned font and fontconfig for the renders.
- `site/`: the dotted-world-map.com page, built by `npm run site` and deployed by `pages.yml`.
- `docs/`: `numbers.md` (generated), `design/options-2.0.md` (the 2.0 option set) and its renders.
- `tsup.config.ts`, `tsconfig.json`, `vitest.config.mts`, `eslint.config.mjs`, `size-baseline.json`.
- `.github/workflows/`: `ci.yml`, `pages.yml` (site), `dependencies.yml` (weekly audit) and
  `release-and-publish.yml`. There is no Dependabot (removed in #205).
- `.github/WORKFLOWS.md`, `.github/WORKFLOW_DIAGRAM.md`, `.github/ACTION_STANDARDS.md`: CI/release docs

## Traps and don't-touch
- The build writes to the repository root: `index`, `without-countries`, `interactive`,
  `svg-dotted-map`, `svg-dotted-map-countries`, `globe` and `webgl`, each as `.js`, `.mjs`, `.d.ts`
  and `.d.mts`, are build output (git-ignored, listed in `package.json` `files`); edit `src/`.
  `package.json` `main`/`exports` point at them, so build before `smoke`, `size`, the scripts or
  anything that imports the package. Never set `clean` in `tsup.config.ts`: with `outDir: '.'` it
  would delete the repository.
- `src/countries.geo.json` is large map data; do not reformat or hand-edit it. tsup ships it encoded
  by `src/countries.ts`, not as JSON.
- Generated files: `docs/numbers.md`, `images/*.svg` and `docs/design/renders/*.svg`. Re-run their
  script instead of editing them. `.gitignore` ignores `*.svg`, so add a new one with `git add -f`.
- A number in the README or on the site comes from `docs/numbers.md`; run `node scripts/measure.mjs`
  again when a change moves it.
- `size-baseline.json` changes only when a size change is meant: copy the gzip column of `npm run size`.
- `typescript` stays on 6.0.x (#250). TypeScript 7 (tried 7.1.2) ships no JavaScript compiler
  API, and three things here need it: `typescript-eslint` (8.77.0, the newest, declares
  `typescript <6.1.0` and throws "typescript-eslint does not support TS 7.0." on load, so
  `npm run lint` fails), tsup's type build (8.5.1 fails in rollup-plugin-dts with "Cannot read
  properties of undefined (reading 'useCaseSensitiveFileNames')"; 9.0.0 asks for
  `@typescript/typescript6`) and the tests that call `ts.transpileModule`. Move to 7 when
  typescript-eslint supports it.
- `package.json` `version` is bumped by the release PR, not by hand.
- `release-and-publish.yml` publishes to npm; change it only with the owner.
- A workflow step that writes into a new folder under `$RUNNER_TEMP` creates it first
  (`mkdir -p`); `npm pack --pack-destination` does not create it.
- This repository is public: workflows run on GitHub-hosted runners (`ubuntu-latest`), never a
  self-hosted runner. Actions are pinned to a full commit SHA with the version in a comment.
