"use client";

import katex from "katex";
import { useRef, useState } from "react";
import { FORMULA_GROUPS, MATRIX_KINDS, matrixTemplate } from "@/lib/formula-templates";
import { Button } from "./ui";

// The picture on a button is drawn once for the life of the page.
const drawn = new Map<string, string>();
export const draw = (latex: string) => {
  let html = drawn.get(latex);
  if (!html) drawn.set(latex, (html = katex.renderToString(latex, { throwOnError: false, strict: "ignore" })));
  return { __html: html };
};

const SIZES = [1, 2, 3, 4, 5, 6];
const MATRICES = "Ma trận, hệ";

/** The groups of the formula panel as tabs, and the buttons of the chosen one. */
export function FormulaPalette({ pick, disabled }: { pick: (latex: string) => void; disabled: boolean }) {
  const [group, setGroup] = useState(0);
  const [size, setSize] = useState({ rows: 2, columns: 2 });
  const tabs = useRef<HTMLDivElement>(null);
  const { name, items } = FORMULA_GROUPS[group];

  const move = (e: React.KeyboardEvent) => {
    const last = FORMULA_GROUPS.length - 1;
    const next = { ArrowRight: group === last ? 0 : group + 1, ArrowLeft: group === 0 ? last : group - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setGroup(next);
    (tabs.current!.children[next] as HTMLElement).focus();
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div ref={tabs} role="tablist" aria-label="Nhóm ký hiệu" className="flex shrink-0 gap-1 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0" onKeyDown={move}>
        {FORMULA_GROUPS.map((g, i) => (
          <button key={g.name} type="button" role="tab" id={`formula-tab-${i}`} aria-selected={i === group} aria-controls="formula-gallery" tabIndex={i === group ? 0 : -1}
            className="min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-lg px-3 text-sm font-semibold hover:bg-bg aria-selected:bg-portal aria-selected:text-on-primary"
            onClick={() => setGroup(i)}>
            {g.name}
          </button>
        ))}
      </div>
      <div id="formula-gallery" role="tabpanel" aria-labelledby={`formula-tab-${group}`} className="flex max-h-40 shrink-0 flex-col gap-2 overflow-y-auto p-0.5 sm:max-h-52">
        {name === MATRICES && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {(["rows", "columns"] as const).map((side) => (
              <label key={side} className="flex items-center gap-1">
                {side === "rows" ? "Số hàng" : "Số cột"}
                <select className="min-h-11 rounded-lg border border-border bg-surface px-2" value={size[side]} onChange={(e) => setSize({ ...size, [side]: Number(e.target.value) })}>
                  {SIZES.map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
            ))}
            {MATRIX_KINDS.map(([env, kind]) => (
              <Button key={env} variant="secondary" disabled={disabled} aria-label={`Chèn ma trận ${kind.toLowerCase()} ${size.rows} × ${size.columns}`}
                onClick={() => pick(matrixTemplate(env, size.rows, size.columns))}>
                {kind}
              </Button>
            ))}
          </div>
        )}
        <div className="grid shrink-0 grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-1.5">
          {items.map(([label, shown, latex]) => (
            <button key={label} type="button" aria-label={label} title={label} disabled={disabled} onClick={() => pick(latex)}
              className="flex min-h-14 min-w-11 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-border bg-surface px-1 py-1 hover:border-portal disabled:cursor-not-allowed disabled:opacity-55">
              <span aria-hidden="true" className="pointer-events-none text-lg" dangerouslySetInnerHTML={draw(shown)} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
