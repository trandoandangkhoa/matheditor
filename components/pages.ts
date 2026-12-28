// The document as sheets of paper: before a block that no longer fits, a gap is drawn that ends one sheet and begins the
// next. Only a picture of it: nothing of this is in the document. In print the gaps are the page breaks (globals.css).
import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { Paper } from "@/lib/doc-nodes";

/** `paper` null: no sheets, as on a phone. */
export type PageOptions = { paper: () => Paper | null; counted: (pages: number) => void };
type Gap = { pos: number; height: number; band: number };

export const PIXELS = 96 / 25.4;
/** Between two sheets, in pixels. */
const BAND = 16;
/** Print rounds a little differently: a sheet is never filled to the last pixel. */
const SPARE = 4;

const key = new PluginKey<DecorationSet>("pages");
const schedules = new WeakMap<EditorView, () => void>();
/** To be called when the paper has changed; all else is noticed. */
export const repaginate = (view: EditorView) => schedules.get(view)?.();

function measure(view: EditorView, paper: Paper) {
  const inside = (paper.width - paper.margins.left - paper.margins.right) * PIXELS;
  const room = (paper.height - paper.margins.top - paper.margins.bottom) * PIXELS - SPARE;
  const frame = view.dom.getBoundingClientRect();
  // The page may be shown larger or smaller than it is.
  const scale = frame.width / inside || 1;
  const drawn = [...view.dom.children].filter((el) => el.classList.contains("page-gap")).map((el) => el.getBoundingClientRect());
  const blocks: { pos: number; node: Node; top: number; bottom: number }[] = [];
  view.state.doc.forEach((node, pos) => {
    const dom = view.nodeDOM(pos);
    if (!(dom instanceof HTMLElement)) return;
    const box = dom.getBoundingClientRect();
    // Where the block would stand without the gaps above it.
    const above = drawn.filter((gap) => gap.top < box.top).reduce((sum, gap) => sum + gap.height, 0);
    blocks.push({ pos, node, top: (box.top - frame.top - above) / scale, bottom: (box.bottom - frame.top - above) / scale });
  });

  const gaps: Gap[] = [];
  let first = 0;
  for (let i = 1; i < blocks.length; i++) {
    const start = blocks[first].top;
    const forced = blocks[i - 1].node.type.name === "pageBreak";
    if (!forced && blocks[i].bottom - start <= room) continue;
    // A heading does not stay behind alone.
    let at = i;
    while (!forced && at - 1 > first && blocks[at - 1].node.type.name === "heading") at--;
    const rest = Math.max(0, room + SPARE - (blocks[at].top - start));
    const band = rest + paper.margins.bottom * PIXELS;
    gaps.push({ pos: blocks[at].pos, height: Math.round(band + BAND + paper.margins.top * PIXELS), band: Math.round(band) });
    first = at;
    i = at;
  }
  const last = blocks.at(-1);
  const under = parseFloat(getComputedStyle(view.dom.lastElementChild ?? view.dom).marginBottom) || 0;
  return { gaps, fill: last ? Math.max(0, Math.round(room + SPARE - under - (last.bottom - blocks[first].top))) : 0 };
}

const draw = (gap: Gap, page: number) => () => {
  const el = document.createElement("div");
  el.className = "page-gap";
  el.contentEditable = "false";
  el.setAttribute("aria-hidden", "true");
  el.style.height = `${gap.height}px`;
  const band = document.createElement("div");
  band.style.cssText = `top:${gap.band}px;height:${BAND}px`;
  band.dataset.page = String(page);
  el.append(band);
  return el;
};

export const Pages = Extension.create<PageOptions>({
  name: "pages",
  addOptions: () => ({ paper: () => null, counted: () => {} }),
  addProseMirrorPlugins() {
    const { paper, counted } = this.options;
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, set) => {
            const gaps = tr.getMeta(key) as Gap[] | undefined;
            return gaps
              ? DecorationSet.create(tr.doc, gaps.map((gap, i) => Decoration.widget(gap.pos, draw(gap, i + 2), { side: -1, ignoreSelection: true, key: `${i}-${gap.height}-${gap.band}` })))
              : set.map(tr.mapping, tr.doc);
          },
        },
        props: { decorations: (state) => key.getState(state) },
        view: (view) => {
          let frame = 0;
          let before = "[]";
          const run = () => {
            frame = 0;
            const sheet = paper();
            if (view.isDestroyed) return;
            const { gaps, fill } = sheet ? measure(view, sheet) : { gaps: [], fill: 0 };
            view.dom.closest<HTMLElement>(".paper")?.style.setProperty("--fill", `${fill}px`);
            counted(gaps.length + 1);
            const now = JSON.stringify(gaps);
            if (now === before) return;
            before = now;
            view.dispatch(view.state.tr.setMeta(key, gaps));
          };
          const schedule = () => void (frame ||= requestAnimationFrame(run));
          schedules.set(view, schedule);
          // Pictures that load, fonts, another width, a change of zoom.
          const watch = new ResizeObserver(schedule);
          watch.observe(view.dom);
          schedule();
          return {
            update: (_, previous) => {
              if (previous.doc.eq(view.state.doc)) return;
              // The gaps have moved with the text: what was drawn last says nothing now.
              before = "";
              schedule();
            },
            destroy: () => {
              cancelAnimationFrame(frame);
              watch.disconnect();
            },
          };
        },
      }),
    ];
  },
});
