// The API stores question text as structured blocks. The server's allow-list is ContentSchema.cs.

export type Mark = "bold" | "italic" | "underline" | "sub" | "sup";
/** Bold on its own is always the "bold" segment, never marks: ["bold"]. */
export type Segment = { t: "text"; v: string; marks?: Mark[] } | { t: "bold"; v: string } | { t: "math"; latex: string };
export type ImageBlock = {
  type: "image"; file_id: string; alt: string; caption?: string; width_hint?: number;
  /** What a drawn figure was made from: this editor keeps it as it is. */
  drawing?: unknown;
  /** Only in what is read; never sent back. */
  url?: string; url_expires_at?: string;
};
export type Block =
  | { type: "text"; segments: Segment[]; align?: "center" | "right" }
  | { type: "math_block"; latex: string }
  | ImageBlock
  | { type: "list"; ordered: boolean; items: Segment[][] }
  | { type: "table"; header?: Segment[][]; rows: Segment[][][]; align?: "center" };

/** Nothing a reader would see: the field is treated as not filled in. */
export const isBlank = (blocks: Block[]) => {
  const blank = (segments: Segment[]) => segments.every((s) => s.t !== "math" && !s.v.trim());
  return blocks.every((b) =>
    b.type === "text" ? blank(b.segments) : b.type === "list" ? b.items.every(blank) : b.type === "table" && [...(b.header ?? []), ...b.rows.flat()].every(blank));
};

/** A copy without the signed URLs the API adds to picture blocks: it refuses them in what is saved. */
export const withoutUrls = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value, (_, v) => (v?.type === "image" && v.url ? { ...v, url: undefined, url_expires_at: undefined } : v)));
