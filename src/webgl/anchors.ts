/// <reference lib="dom" />
// cobe's bindable markers and arcs: for each one with an `id`, a 1-pixel
// <div> at its place in the globe's wrapper, named `--cobe-{id}` (an arc's
// `--cobe-arc-{id}`) for CSS anchor positioning, and `--cobe-visible-{id}`
// (`--cobe-visible-arc-{id}`) set to 1 on :root while it is in front.
// Each globe has its own divs and its own <style>, but the names are the
// whole page's, as cobe's are, so an id must be unique on the page: two
// globes that both use one id give two anchors of one name, and its variable
// is 1 while either is in front.
import {
  arcMiddle,
  arcRange,
  getView,
  markerPoint,
  type Projected,
  type Settings,
} from './scene';

export interface Anchors {
  update: (settings: Settings) => void;
  remove: () => void;
}

// An `id` as the end of a CSS name. It often comes from a page's data, and
// goes into an inline style and into a <style> for the whole page, so every
// character that a CSS name cannot hold as it is, such as `;`, `}` or a space,
// is written as a CSS escape: the hex code and a space. The name is the same
// to CSS, and the id adds no declaration and no rule. Letters, digits, `_`,
// `-` and every character past ASCII are kept as they are.
const cssName = (id: string): string =>
  id.replace(
    /[^\w\-\u0080-￿]/g,
    (char) => `\\${char.charCodeAt(0).toString(16)} `,
  );

export const anchors = (wrapper: HTMLElement): Anchors => {
  const style = document.createElement('style');
  document.head.append(style);
  const divs = new Map<string, HTMLElement>();
  return {
    update: (settings) => {
      const { project } = getView(settings);
      const seen = new Set<string>();
      let visible = '';
      const place = (name: string, at: Projected | undefined) => {
        seen.add(name);
        let div = divs.get(name);
        if (!div) {
          div = document.createElement('div');
          div.style.cssText = `position:absolute;width:1px;height:1px;pointer-events:none;anchor-name:--cobe-${cssName(name)}`;
          wrapper.append(div);
          divs.set(name, div);
        }
        if (at) {
          div.style.left = `${((at.x + 1) / 2) * 100}%`;
          div.style.top = `${((1 - at.y) / 2) * 100}%`;
        }
        if (at?.visible) visible += `--cobe-visible-${cssName(name)}:1;`;
      };
      for (const marker of settings.markers) {
        if (marker.id) place(marker.id, project(markerPoint(settings, marker)));
      }
      for (const arc of settings.arcs) {
        if (!arc.id) continue;
        const middle = arcMiddle(settings, arc);
        const [start, end] = arcRange(arc);
        const at = middle && project(middle);
        place(
          `arc-${arc.id}`,
          at && { ...at, visible: at.visible && start <= 0.5 && end >= 0.5 },
        );
      }
      for (const [name, div] of divs) {
        if (!seen.has(name)) {
          div.remove();
          divs.delete(name);
        }
      }
      const text = `:root{${visible}}`;
      if (style.textContent !== text) style.textContent = text;
    },
    remove: () => {
      for (const div of divs.values()) div.remove();
      style.remove();
    },
  };
};
