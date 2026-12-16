<!--
question: How do I migrate Aceternity UI's World Map to dotted-world-map?
title: Migrate Aceternity UI's World Map to dotted-world-map
name: Migrate Aceternity UI's World Map
description: Aceternity UI's World Map on dotted-world-map, an alternative to dotted-map: change one import in world-map.tsx. What stays the same, what differs, the sizes.
answer: Change one line of the component: in `world-map.tsx`, import `DottedMap` from `dotted-world-map` instead of `dotted-map`. The component passes every option whose default differs, so its dots keep their size, colour and layout. The map is a little wider, because this library draws the world from longitude -179 to 179: pass `region` to keep dotted-map's crop.
related: migrate/dotted-map, react, dark-mode
-->
Run `npm uninstall dotted-map`, then `npm install dotted-world-map`.

## The import change

Aceternity UI's World Map is a file of your project, `world-map.tsx`, in `components/ui/` or where `npx shadcn add` put it. Change the import at its top:

| Before | After |
| --- | --- |
| `import DottedMap from "dotted-map"` | `import DottedMap from "dotted-world-map"` |

The component uses the library for its dots: it makes one map, and shows the SVG that `getSVG()` returns in an `<img>`. Its lines and labels are the component's own drawing, over that image. This file makes the same two calls, with the colours of the component's light theme:

<!--migrate:world-map.mjs-->

## What stays the same

- The dots: the component passes `grid`, `radius`, `color`, `shape` and `backgroundColor`, the options whose defaults differ, so the dots keep their size, colour and layout.
- The component: its props, its markup and its animation. It still gets an SVG string, and still shows it in an `<img>`.
- The grid is kept after the first map: the component makes a map on each render, and only the first one computes the grid.

## What differs

| What | With dotted-map | With dotted-world-map | What to do |
| --- | --- | --- | --- |
| The world | From longitude -168 to 168. | From -179 to 179: the map is wider, so New Zealand and the east of Siberia come into view, and the rest of the land is a little smaller in the same box. | To keep dotted-map's crop, add `region: { lat: { min: -56, max: 71 }, lng: { min: -168, max: 168 } }` to `new DottedMap()`. |
| The lines and labels | Placed over the image by the component's own maths. | The same maths, over a map whose land has moved a little. | Check them against the new map, or keep the crop with `region`. |
| The `viewBox` | Starts at `0 0`: the dots on the edges are cut in half. | Starts at `-0.5 -0.5`, so every dot is whole. | Nothing. |
| Node.js | 18 or later. | 22.12 or later, where the component is rendered on a server. | Nothing for the browser. |

[Migrate from dotted-map](/migrate/dotted-map/) has every default that differs, for the code of your own that calls the library.

## Measured

<!--measured-->

Sizes are in bytes. The component is a client component, so the library is in the JavaScript your visitors download: read the rows named "main entry bundled". It makes its map at `height: 100`: the rows named "world grid, height 100" time the first map and the ones after it. Timings vary between runs and machines: read them as a ratio.

<!--versus:dotted-map-->

The [comparison page](/compare/) has every library and every row.
