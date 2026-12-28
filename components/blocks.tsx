"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { Block, Segment } from "@/lib/blocks";
import { Formula } from "./math";

// Read-only view of question content, shared by the test, the teacher's preview and results.
// Text stays React text; only KaTeX's own output is inserted as HTML.
const WRAP = { bold: "b", italic: "i", underline: "u", sub: "sub", sup: "sup" } as const;

const inline = (segments: Segment[]) =>
  segments.map((s, i) => {
    if (s.t === "math") return <Formula key={i} latex={s.latex} />;
    const marks = s.t === "bold" ? (["bold"] as const) : (s.marks ?? []);
    return (
      <span key={i}>
        {marks.reduceRight<React.ReactNode>((inner, mark) => {
          const Tag = WRAP[mark];
          return <Tag>{inner}</Tag>;
        }, s.v)}
      </span>
    );
  });

/**
 * A picture behind a short-lived signed URL. When it no longer loads (the page stayed open), one new URL is asked
 * for; the API gives it only to those who may see the picture.
 */
export function BlockImage({ id, url, alt, width }: { id: string; url?: string; alt: string; width?: number }) {
  const [renewed, setRenewed] = useState<{ from?: string; url: string } | null>(null);
  const source = renewed && renewed.from === url ? renewed.url : url;
  if (!source)
    return <p role="img" aria-label={alt} className="rounded-lg border border-dashed border-border p-3 text-sm text-muted">Hình chưa hiển thị được: {alt}</p>;
  const renew = () => {
    if (renewed?.from === url) return;
    api<{ url: string }>(`files/${id}/download-url`).then((r) => setRenewed({ from: url, url: r.url }), () => {});
  };
  return (
    // next/image would cache the signed URL past its expiry. No link around it: a tap on a picture inside an
    // answer option has to choose the option.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={source} alt={alt} decoding="async" onError={renew} style={{ maxWidth: width && `min(${width}px, 100%)` }} className="h-auto max-w-full" />
  );
}

const ALIGN = { center: "text-center", right: "text-right" };

export function Blocks({ blocks }: { blocks: Block[] | undefined }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 whitespace-pre-wrap break-words">
      {blocks?.map((block, i) => {
        switch (block.type) {
          case "text":
            return <p key={i} className={`formula-line ${block.align ? ALIGN[block.align] : ""}`}>{inline(block.segments)}</p>;
          case "math_block":
            return <Formula key={i} latex={block.latex} display />;
          case "image":
            return (
              <figure key={i}>
                <BlockImage id={block.file_id} url={block.url} alt={block.alt ?? ""} width={block.width_hint} />
                {block.caption && <figcaption className="text-sm text-muted">{block.caption}</figcaption>}
              </figure>
            );
          case "list": {
            const List = block.ordered ? "ol" : "ul";
            return (
              <List key={i} className={`pl-6 ${block.ordered ? "list-decimal" : "list-disc"}`}>
                {/* The line inside, not the item, scrolls: a scrolling item would lose its number. */}
                {block.items.map((item, n) => <li key={n}><div className="formula-line">{inline(item)}</div></li>)}
              </List>
            );
          }
          case "table":
            return (
              <div key={i} className="overflow-x-auto">
                <table className={`border-collapse text-sm ${block.align === "center" ? "mx-auto text-center" : ""}`}>
                  {block.header && <thead><tr>{block.header.map((cell, c) => <th key={c} className="border border-border px-3 py-1">{inline(cell)}</th>)}</tr></thead>}
                  <tbody>{block.rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c} className="border border-border px-3 py-1">{inline(cell)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            );
          default:
            // A type added later than this page: show nothing rather than guess.
            return null;
        }
      })}
    </div>
  );
}
