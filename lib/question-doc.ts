// Between the stored blocks (lib/blocks.ts) and the editor's document, as Tiptap JSON. Plain functions: node:test loads them.
import type { Block, Mark, Segment } from "./blocks.ts";

export type DocNode = { type: string; attrs?: Record<string, unknown>; content?: DocNode[]; marks?: { type: string }[]; text?: string };

/** Stored mark and editor mark, in the order the API wants them. */
const MARKS: [Mark, string][] = [["bold", "bold"], ["italic", "italic"], ["underline", "underline"], ["sub", "subscript"], ["sup", "superscript"]];

const node = (type: string, content: DocNode[], attrs?: Record<string, unknown>): DocNode =>
  ({ type, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) });

function inline(segments: Segment[]): DocNode[] {
  return segments.flatMap((s) => {
    if (s.t === "math") return [{ type: "mathInline", attrs: { latex: s.latex } }];
    const names: Mark[] = s.t === "bold" ? ["bold"] : (s.marks ?? []);
    const marks = MARKS.filter(([stored]) => names.includes(stored)).map(([, type]) => ({ type }));
    const styled = marks.length ? { marks } : {};
    // A line break carries the marks of its text, so the run stays one segment on the way back.
    return s.v.split("\n").flatMap((text, i) => [
      ...(i ? [{ type: "hardBreak", ...styled }] : []),
      ...(text ? [{ type: "text", text, ...styled }] : []),
    ]);
  });
}

/** The paragraphs of one place (a block, list item or table cell), a line break between them. */
function segments(paragraphs: DocNode[] = []): Segment[] {
  const runs: ({ latex: string } | { v: string; marks: Mark[] })[] = [];
  const add = (v: string, marks: Mark[]) => {
    const last = runs.at(-1);
    if (last && "v" in last && last.marks.join() === marks.join()) last.v += v;
    else runs.push({ v, marks });
  };
  paragraphs.forEach((paragraph, i) => {
    if (i) add("\n", []);
    for (const child of paragraph.content ?? []) {
      if (child.type === "mathInline") runs.push({ latex: child.attrs!.latex as string });
      else add(child.type === "hardBreak" ? "\n" : child.text!, MARKS.filter(([, type]) => child.marks?.some((m) => m.type === type)).map(([stored]) => stored));
    }
  });
  return runs.map((run): Segment =>
    "latex" in run ? { t: "math", latex: run.latex }
    : !run.marks.length ? { t: "text", v: run.v }
    : run.marks.join() === "bold" ? { t: "bold", v: run.v }
    : { t: "text", v: run.v, marks: run.marks });
}

/**
 * The format has no merged cells and one paragraph in a cell: a pasted span becomes empty cells where it reached,
 * and the paragraphs of a cell become lines of one.
 */
export function tidyTable(table: DocNode): DocNode {
  const covered: number[] = []; // rows still covered by a cell from above, per column
  const rows = (table.content ?? []).map((row) => {
    const cells: DocNode[] = [];
    const type = row.content?.[0]?.type ?? "tableCell";
    const skip = () => {
      while (covered[cells.length] > 0) {
        covered[cells.length]--;
        cells.push(node(type, [{ type: "paragraph" }]));
      }
    };
    for (const cell of row.content ?? []) {
      skip();
      const lines = (cell.content ?? []).flatMap((p, i) => [...(i ? [{ type: "hardBreak" }] : []), ...(p.content ?? [])]);
      const { colspan = 1, rowspan = 1 } = (cell.attrs ?? {}) as { colspan?: number; rowspan?: number };
      for (let k = 0; k < Math.min(Math.max(colspan, 1), 20); k++) {
        covered[cells.length] = rowspan - 1;
        cells.push(node(cell.type, [node("paragraph", k ? [] : lines)]));
      }
    }
    skip();
    return node("tableRow", cells);
  });
  return node("table", rows, table.attrs);
}

export function toDoc(blocks: Block[]): DocNode {
  const paragraph = (s: Segment[], align?: string) => node("paragraph", inline(s), align ? { textAlign: align } : undefined);
  const content = blocks.map((block): DocNode => {
    switch (block.type) {
      case "text":
        return paragraph(block.segments, block.align);
      case "math_block":
        return { type: "mathBlock", attrs: { latex: block.latex } };
      case "image": {
        const { type, ...attrs } = block;
        void type;
        return { type: "picture", attrs };
      }
      case "list":
        return node(block.ordered ? "orderedList" : "bulletList", block.items.map((item) => node("listItem", [paragraph(item)])));
      case "table": {
        const row = (type: string) => (cells: Segment[][]) => node("tableRow", cells.map((c) => node(type, [paragraph(c)])));
        const rows = [...(block.header ? [row("tableHeader")(block.header)] : []), ...block.rows.map(row("tableCell"))];
        return node("table", rows, block.align ? { align: block.align } : undefined);
      }
    }
  });
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

export function fromDoc(doc: DocNode): Block[] {
  return (doc.content ?? []).flatMap((block): Block[] => {
    const attrs = (block.attrs ?? {}) as Record<string, never>;
    switch (block.type) {
      case "paragraph": {
        const s = segments([block]);
        return s.length ? [{ type: "text", segments: s, ...(attrs.textAlign ? { align: attrs.textAlign } : {}) }] : [];
      }
      case "mathBlock":
        return [{ type: "math_block", latex: attrs.latex }];
      case "picture": {
        const kept = ["caption", "width_hint", "drawing", "url", "url_expires_at"].filter((name) => attrs[name] != null);
        return [{ type: "image", file_id: attrs.file_id, alt: attrs.alt, ...Object.fromEntries(kept.map((name) => [name, attrs[name]])) }];
      }
      case "bulletList":
      case "orderedList": {
        const items = (block.content ?? []).flatMap((item) => (item.content ?? []).map((p) => segments([p]))).filter((s) => s.length);
        return items.length ? [{ type: "list", ordered: block.type === "orderedList", items }] : [];
      }
      case "table": {
        const rows = tidyTable(block).content ?? [];
        // The API wants at least one row under a header.
        const headed = rows.length > 1 && !!rows[0].content?.every((c) => c.type === "tableHeader");
        const cells = rows.map((row) => (row.content ?? []).map((c) => segments(c.content)));
        return [{ type: "table", ...(headed ? { header: cells[0] } : {}), rows: cells.slice(headed ? 1 : 0), ...(attrs.align ? { align: attrs.align } : {}) }];
      }
      default:
        return [];
    }
  });
}

/** False for content this editor would drop, such as a block type added later: it must then be left alone. */
export const isSupported = (blocks: Block[]) =>
  blocks.every((b) => {
    if (!["text", "math_block", "image", "list", "table"].includes(b.type)) return false;
    const places = b.type === "text" ? [b.segments] : b.type === "list" ? b.items : b.type === "table" ? [b.header ?? [], ...b.rows].flat() : [];
    return places.flat().every((s) => ["text", "bold", "math"].includes(s.t));
  });

/** The same blocks always in the same words, to tell whether anything really changed. */
export const canonical = (blocks: Block[]) => fromDoc(toDoc(blocks));
