// A document as Tiptap JSON, the form it is kept in. Plain functions: node:test loads them.

export type DocNode = { type: string; attrs?: Record<string, unknown>; content?: DocNode[]; marks?: { type: string; attrs?: Record<string, unknown> }[]; text?: string };

/** The paper, in millimetres. */
export type Paper = { width: number; height: number; margins: { top: number; right: number; bottom: number; left: number } };
export const PAPER: Paper = { width: 210, height: 297, margins: { top: 20, right: 20, bottom: 20, left: 20 } };

/** How a run of text looks beyond its marks; sizes in points, colours as #rrggbb. Null or absent: as the page has it. */
export type Look = { color?: string | null; background?: string | null; size?: number | null; font?: string | null };

/** The text sizes of the page, in points. globals.css and docx.ts draw the same. */
export const SIZES = { title: 20, 1: 16, 2: 14, 3: 12, text: 12 } as const;
export const DEFAULT_FONT = "Times New Roman";
export const FONTS = ["Times New Roman", "Arial", "Calibri", "Cambria", "Courier New", "Georgia", "Tahoma", "Verdana"];

const node = (type: string, content: DocNode[]): DocNode => ({ type, ...(content.length ? { content } : {}) });

/** The editor has no merged cells: a pasted span becomes empty cells where it reached. */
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
      const { colspan = 1, rowspan = 1 } = (cell.attrs ?? {}) as { colspan?: number; rowspan?: number };
      for (let k = 0; k < Math.min(Math.max(colspan, 1), 20); k++) {
        covered[cells.length] = rowspan - 1;
        cells.push(node(cell.type, !k && cell.content?.length ? cell.content : [{ type: "paragraph" }]));
      }
    }
    skip();
    return node("tableRow", cells);
  });
  // Rows of one length, as Word wants them.
  const width = Math.max(0, ...rows.map((r) => r.content?.length ?? 0));
  for (const row of rows) while ((row.content ??= []).length < width) row.content.push(node(row.content[0]?.type ?? "tableCell", [{ type: "paragraph" }]));
  return node("table", rows);
}

/** Every node of one type, wherever it stands. */
export const nodesOf = (doc: DocNode, type: string): DocNode[] => [...(doc.type === type ? [doc] : []), ...(doc.content ?? []).flatMap((kid) => nodesOf(kid, type))];
