"use client";

import { useEffect, useRef, useState } from "react";
import type { MathfieldElement } from "mathlive";
import { fitTemplate } from "@/lib/formula-templates";
import { checkLatex, sameDrawing, syntaxError, tidyLatex } from "@/lib/latex-check";
import { STRUCTURE_KEYS, suggest, type Suggestion } from "@/lib/latex-suggest";
import { clipboardFormulas } from "@/lib/office-math";
import { FormulaLibrary } from "./formula-library";
import { FormulaPalette } from "./formula-palette";
import { Formula } from "./math";
import { Button } from "./ui";

const HISTORY = [["undo", "Hoàn tác", "↶"], ["redo", "Làm lại", "↷"], ["selectAll", "Chọn tất cả", "Chọn hết"], ["deleteAll", "Xóa hết", "Xóa hết"]] as const;
const GRID = [["addRowAfter", "Thêm hàng"], ["removeRow", "Xóa hàng"], ["addColumnAfter", "Thêm cột"], ["removeColumn", "Xóa cột"]] as const;
const SHORTCUTS = [
  ["/", "phân số"], ["^", "số mũ"], ["_", "chỉ số dưới"], ["sqrt", "căn bậc hai"], ["Tab, Shift+Tab", "ô tiếp theo, ô trước"], ["Phím mũi tên", "di chuyển, ra khỏi ô"],
  ...Object.entries(STRUCTURE_KEYS).map(([key, [, name]]) => [`Ctrl+${key.toUpperCase()}`, name]),
  ["Shift + mũi tên", "chọn một phần"], ["Ctrl+A", "chọn tất cả"], ["Ctrl+C, Ctrl+X, Ctrl+V", "chép, cắt, dán (dán được mã LaTeX)"], ["Ctrl+Z, Ctrl+Y", "hoàn tác, làm lại"], ["Esc", "đóng bảng công thức"],
];

/** A formula copied from a document often comes with its delimiters. */
const undelimited = (text: string) =>
  /^(?:\$\$([\s\S]+)\$\$|\$([^$]+)\$|\\\[([\s\S]+)\\\]|\\\(([\s\S]+)\\\))$/.exec(text.trim())?.slice(1).find(Boolean)?.trim();

const MANY = "Chưa dán: có nhiều công thức. Hãy đóng bảng này rồi dán thẳng vào ô soạn thảo.";
const BOARD_KEY = "mp.formula-board";
type Board = "symbols" | "library" | "none";
/** The open board is only a convenience of this browser. */
const savedBoard = (): Board => {
  try {
    const saved = localStorage.getItem(BOARD_KEY);
    return saved === "library" || saved === "none" ? saved : "symbols";
  } catch {
    return "symbols";
  }
};

/** The table, matrix or system the caret is in, as its environment name. */
function gridAt(field: MathfieldElement) {
  let depth = field.getElementInfo(field.position)?.depth ?? 0;
  // Offsets after the caret with a smaller depth are, one after the other, the atoms it is inside.
  for (let i = field.position + 1; i <= field.lastOffset && depth > 0; i++) {
    const info = field.getElementInfo(i);
    if (info?.depth === undefined || info.depth >= depth) continue;
    depth = info.depth;
    const environment = /^\\begin\{([A-Za-z*]+)\}/.exec(info.latex ?? "")?.[1];
    if (environment) return environment;
  }
  return null;
}

/**
 * The formula panel (MathLive, loaded only when first opened). Returns LaTeX; nobody has to type it (design U6).
 * `initial` is the formula being edited; `canBlock` is false where a formula cannot have its own line.
 */
export function MathInput({ insert, close, initial, seed, block, canBlock }: {
  insert: (latex: string, block: boolean) => void; close: () => void; initial?: string; seed?: string; block: boolean; canBlock: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  /** Height of the virtual keyboard over the bottom of the page: the panel keeps clear of it. */
  const [under, setUnder] = useState(0);
  const field = useRef<MathfieldElement | null>(null);
  /** A second field nobody sees: tells whether the visual editor can hold a formula before it goes in. */
  const probe = useRef<MathfieldElement | null>(null);
  const [start] = useState(initial ?? "");
  // What the field was last given, and how the field spells it: typing that ends there again gives the source back
  // as it was, so neither an untouched formula nor hand-written LaTeX is rewritten in MathLive's spelling.
  const base = useRef({ source: start, shown: "" });
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [source, setSource] = useState(start);
  const [drawable, setDrawable] = useState(() => (syntaxError(start, block) ? "" : start));
  const [mode, setMode] = useState<"visual" | "latex">("visual");
  /** The field does not show all of the source; editing there would lose the rest. */
  const [lossy, setLossy] = useState(false);
  const [grid, setGrid] = useState<string | null>(null);
  const [ownLine, setOwnLine] = useState(block);
  const [expanded, setExpanded] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [copied, setCopied] = useState("");
  const [board, setBoard] = useState<Board>(savedBoard);
  const [hints, setHints] = useState<{ from: number; items: Suggestion[]; at: number } | null>(null);

  const broken = source.trim() ? syntaxError(source, ownLine) : null;
  // What was typed in the field itself must stay editable there, so that it can be taken back.
  const [typed, setTyped] = useState(false);
  const locked = lossy || (broken !== null && !typed);
  const preview = broken ? drawable : source;
  // In LaTeX mode errors show as the source is typed; in the visual editor empty boxes are normal until "Xong".
  const error = mode === "latex" ? ((source.trim() && checkLatex(source, ownLine)) || problem) : (broken ?? problem);

  /** A new source, from the field or from the text area. */
  const change = (next: string, byField = false) => {
    setTyped(byField);
    setSource(next);
    if (!next.trim() || !syntaxError(next, ownLine)) setDrawable(next);
    setProblem(null);
    setLeaving(false);
    setCopied("");
  };
  // MathLive's own commands are unknown to KaTeX and the API.
  const spelled = (math: MathfieldElement) => tidyLatex(math.getValue("latex-expanded").trim());
  const read = () => spelled(field.current!);
  /** Whether the visual editor keeps all of a formula; what it would drop must not go in without a word. */
  const fits = (latex: string) => {
    const math = probe.current;
    if (!math) return true;
    math.value = latex;
    return math.errors.length === 0 && sameDrawing(latex, spelled(math));
  };
  const inField = () => {
    const now = read();
    return now === base.current.shown ? base.current.source : now;
  };
  /** The formula as it is now: MathLive reports a key a moment late, and `source` would lack the last ones. */
  const latest = () => (mode === "visual" && field.current && !locked ? inField() : source);
  const fromField = () => {
    change(inField(), true);
    setGrid(gridAt(field.current!));
  };
  /** Shows a source in the field. One that cannot be read leaves the last good formula there. */
  const show = (next: string) => {
    const math = field.current;
    if (!math || (next.trim() && syntaxError(next, true))) return;
    math.value = next;
    base.current = { source: next, shown: read() };
    setLossy(!!next.trim() && (math.errors.length > 0 || !sameDrawing(next, base.current.shown)));
    setGrid(null);
  };

  // The listeners stay for the life of the field; what they call is that of the last render.
  const listener = useRef<{ press: (template: string) => void; fromField: () => void; show: (next: string) => void; keys: (e: KeyboardEvent) => void; paste: (e: ClipboardEvent) => void } | null>(null);

  useEffect(() => {
    let live = true;
    const resized = () => setUnder(Math.round(window.mathVirtualKeyboard.boundingRect.height));
    Promise.all([import("mathlive"), import("mathlive/fonts.css")])
      .then(([{ MathfieldElement }]) => {
        if (!live || !host.current) return;
        // Fonts come with the bundle above; no sounds, and nothing is fetched from another host.
        MathfieldElement.fontsDirectory = null;
        MathfieldElement.soundsDirectory = null;
        const element = new MathfieldElement();
        element.setAttribute("aria-label", "Ô nhập công thức");
        element.style.cssText = "display:block;width:100%;font-size:1.25rem;padding:8px;border-radius:8px;min-height:56px;border:1px solid var(--border);background:var(--surface);color:var(--text)";
        const hidden = new MathfieldElement();
        hidden.readOnly = true;
        hidden.inert = true;
        hidden.setAttribute("aria-hidden", "true");
        hidden.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;visibility:hidden";
        host.current.replaceChildren(element, hidden);
        probe.current = hidden;
        // Capture phase: before MathLive handles the key or the paste itself.
        element.addEventListener("keydown", (e) => listener.current!.keys(e), true);
        element.addEventListener("paste", (e) => listener.current!.paste(e), true);
        element.addEventListener("input", () => listener.current!.fromField());
        element.addEventListener("selection-change", () => setGrid(gridAt(element)));
        field.current = element;
        listener.current!.show(base.current.source);
        setState("ready");
        window.mathVirtualKeyboard.addEventListener("geometrychange", resized);
        element.focus();
        if (seed) listener.current!.press(seed);
      })
      .catch(() => live && setState("failed"));
    return () => {
      live = false;
      field.current = null;
      probe.current = null;
      window.mathVirtualKeyboard?.removeEventListener("geometrychange", resized);
      window.mathVirtualKeyboard?.hide();
    };
    // The panel is made anew for each formula.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (under) panel.current?.scrollIntoView({ block: "nearest" });
  }, [under]);

  /** Writes into the text area the way typing does, so that its own undo keeps working. */
  const write = (value: string, all = false) => {
    const area = text.current!;
    area.focus();
    if (all) area.select();
    if (value) document.execCommand("insertText", false, value);
    else document.execCommand("delete");
  };

  const press = (template: string) => {
    if (mode === "latex") {
      const area = text.current!;
      const from = area.selectionStart;
      const selected = area.value.slice(from, area.selectionEnd);
      let latex = template.replace("#@", () => selected || "#?").replace(/#[@?]/g, "\\placeholder{}");
      // A command needs a space before the letters that follow it.
      if (/\\[A-Za-z]+$/.test(latex) && /^[A-Za-z]/.test(area.value.slice(area.selectionEnd))) latex += " ";
      write(latex);
      const box = latex.indexOf("\\placeholder{}");
      if (box >= 0) area.setSelectionRange(from + box, from + box + "\\placeholder{}".length);
      return;
    }
    const math = field.current;
    if (!math) return;
    // A chosen empty box is not a selection to wrap.
    const selected = !math.selectionIsCollapsed && math.getValue(math.selection, "latex") !== "\\placeholder{}";
    const to = math.position;
    const left = math.getElementInfo(to)?.latex ?? "";
    const { latex, wrap } = fitTemplate(template, selected, left);
    if (wrap) {
      // The nearest start that reaches past the script, so the base comes with it.
      let from = to - 1;
      while (from > 0 && math.getValue(from, to, "latex").length <= left.length) from--;
      math.selection = { ranges: [[from, to]] };
    }
    math.insert(latex, { selectionMode: "placeholder", focus: true });
    fromField();
  };

  /** A whole formula of the library. */
  const place = (latex: string) => {
    if (mode === "latex") return press(latex);
    if (!latest().trim()) {
      change(latex);
      show(latex);
      field.current?.focus();
    } else if (fits(latex)) press(latex);
    else setProblem("Ô trực quan không giữ được hết công thức này nên chưa chèn. Hãy chuyển sang chế độ LaTeX rồi chèn.");
  };

  /** Ctrl + key inserts a structure, as in MathType. Not Cmd: on a Mac those belong to the browser. */
  const keys = (e: KeyboardEvent) => {
    if (!e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || locked) return;
    const structure = STRUCTURE_KEYS[e.key.toLowerCase()];
    if (!structure) return;
    e.preventDefault();
    e.stopPropagation();
    press(structure[0]);
  };
  const paste = (e: ClipboardEvent) => {
    // From Word or MathType. A formula copied from a field has neither form.
    const formulas = locked ? [] : clipboardFormulas(e.clipboardData);
    if (formulas.length) {
      e.preventDefault();
      e.stopPropagation();
      if (formulas.length > 1) setProblem(MANY);
      else place(formulas[0]);
      return;
    }
    const text = e.clipboardData?.getData("text/plain") ?? "";
    const latex = undelimited(text) ?? text.trim();
    // Plain numbers and letters are MathLive's own business, and so is what was copied from a field and is whole.
    if (locked || !latex.includes("\\")) return;
    const wrong = syntaxError(latex, true);
    if (!wrong && fits(latex)) return;
    e.preventDefault();
    e.stopPropagation();
    setProblem(wrong ? `Chưa dán: ${wrong}` : "Chưa dán: ô trực quan không giữ được hết mã này. Hãy dán ở chế độ LaTeX.");
  };

  useEffect(() => {
    listener.current = { press, fromField, show, keys, paste };
    if (field.current) field.current.readOnly = locked;
  });

  const showHints = () => {
    const area = text.current!;
    const found = area.selectionStart === area.selectionEnd ? suggest(area.value, area.selectionStart) : null;
    setHints(found && { ...found, at: 0 });
  };
  const takeHint = (item: Suggestion) => {
    const area = text.current!;
    area.setSelectionRange(hints!.from, area.selectionStart);
    setHints(null);
    // The selection is the half-typed command: it is replaced, not wrapped.
    press(item.latex);
    setHints(null);
  };
  const hintKeys = (e: React.KeyboardEvent) => {
    if (!hints) return;
    const last = hints.items.length - 1;
    const next = { ArrowDown: hints.at === last ? 0 : hints.at + 1, ArrowUp: hints.at === 0 ? last : hints.at - 1 }[e.key];
    if (next !== undefined) setHints({ ...hints, at: next });
    else if (e.key === "Enter" || e.key === "Tab") takeHint(hints.items[hints.at]);
    else return;
    e.preventDefault();
  };
  const openBoard = (next: Board) => {
    setBoard(next);
    try {
      localStorage.setItem(BOARD_KEY, next);
    } catch {
      // Private window: the choice lasts as long as the panel.
    }
  };

  const command = (name: (typeof HISTORY)[number][0] | (typeof GRID)[number][0]) => {
    if (mode === "latex") {
      if (name === "deleteAll") write("", true);
      else if (name === "selectAll") text.current!.select();
      else {
        text.current!.focus();
        document.execCommand(name);
      }
      return;
    }
    const math = field.current!;
    math.focus();
    if (name === "deleteAll") {
      // A paste leaves MathLive no undo step of its own; writing the formula over itself makes one.
      math.executeCommand("selectAll");
      math.insert(math.getValue());
    }
    math.executeCommand(name);
    if (name !== "selectAll") fromField();
  };

  const switchTo = (next: "visual" | "latex") => {
    if (next === mode) return;
    setMode(next);
    setHints(null);
    window.mathVirtualKeyboard?.hide();
    setTimeout(() => (next === "latex" ? text.current : field.current)?.focus());
  };

  const done = () => {
    // "\alpha" still being typed is not part of the formula yet and would be left out without a word.
    if (mode === "visual" && field.current?.mode === "latex") return setProblem("Còn lệnh đang gõ dở (bắt đầu bằng \\). Nhấn Enter trong ô công thức rồi bấm Xong.");
    // An untouched formula that stays where it is keeps its own spelling, whatever it is.
    const now = latest();
    if (now !== start || ownLine !== block) {
      const found = checkLatex(now, ownLine);
      if (found) return setProblem(found);
      insert(now, ownLine);
    }
    close();
  };

  const copy = () =>
    navigator.clipboard.writeText(source).then(() => setCopied("Đã chép mã LaTeX."), () => setCopied("Không chép được. Hãy chọn mã ở chế độ LaTeX rồi chép."));

  const escape = (e: React.KeyboardEvent) => {
    // In the field, "\" opens MathLive's command entry, and Escape there belongs to it.
    if (e.key !== "Escape" || (field.current?.mode === "latex" && mode === "visual")) return;
    e.preventDefault();
    e.stopPropagation();
    if (hints) setHints(null);
    else if (leaving) setLeaving(false);
    else if (expanded) setExpanded(false);
    else if (latest() !== start || ownLine !== block) setLeaving(true);
    else close();
  };

  return (
    <div role="group" aria-label="Công thức" onKeyDownCapture={escape} data-formula-expanded={expanded || undefined}
      // A click on a button must not take the caret out of the formula.
      onMouseDown={(e) => (e.target as Element).closest("button") && e.preventDefault()}
      ref={panel} style={under ? (expanded ? { bottom: under + 4 } : { maxHeight: `calc(100dvh - ${under + 16}px)`, scrollMarginBottom: under + 8 }) : undefined}
      className={`flex flex-col rounded-lg border border-portal bg-surface px-2 pt-2 ${expanded ? "fixed inset-1 z-50 shadow-2xl sm:inset-4" : "max-h-[60dvh] max-sm:max-h-[80dvh]"}`}>
      {/* The buttons below stay outside of what scrolls, else they would cover it. */}
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-2">
      {/* One scrolling row on a phone, where every line of height counts. */}
      <div className="flex shrink-0 flex-wrap items-center gap-1 max-sm:flex-nowrap max-sm:overflow-x-auto">
        <div role="group" aria-label="Chế độ soạn" className="flex shrink-0 gap-1">
          {([["visual", "Trực quan"], ["latex", "LaTeX"]] as const).map(([id, label]) => (
            <Button key={id} variant="secondary" aria-pressed={mode === id} className="aria-pressed:border-portal aria-pressed:text-portal" onClick={() => switchTo(id)}>{label}</Button>
          ))}
        </div>
        <div role="group" aria-label="Chỉnh sửa" className="flex shrink-0 gap-1">
          {HISTORY.map(([id, label, shown]) => (
            <Button key={id} variant="secondary" aria-label={label} title={label} className="min-w-11 px-3" disabled={state !== "ready" || (mode === "visual" && locked && id !== "selectAll")}
              onClick={() => command(id)}>{shown}</Button>
          ))}
        </div>
        <div role="group" aria-label="Bảng chọn" className="flex shrink-0 gap-1">
          {([["symbols", "Ký hiệu"], ["library", "Thư viện"]] as const).map(([id, label]) => (
            <Button key={id} variant="secondary" aria-expanded={board === id} aria-controls="formula-board" title={board === id ? `Thu gọn ${label.toLowerCase()}` : `Mở ${label.toLowerCase()}`}
              className="aria-expanded:border-portal aria-expanded:text-portal" onClick={() => openBoard(board === id ? "none" : id)}>{label} {board === id ? "▴" : "▾"}</Button>
          ))}
        </div>
        <Button variant="secondary" className="ml-auto shrink-0 max-sm:order-first max-sm:ml-0" aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Thu nhỏ" : "Mở rộng"}</Button>
      </div>

      {/* On a phone and beside the page the formula comes first and the buttons under it, else they push it out of sight. */}
      <div id="formula-board" className={`min-w-0 shrink-0 max-sm:order-1 lg:order-1 ${board === "none" ? "hidden" : ""}`}>
        {board === "symbols" && <FormulaPalette pick={press} disabled={(mode === "visual" && (state !== "ready" || locked))} />}
        {board === "library" && <FormulaLibrary pick={place} current={latest} disabled={(mode === "visual" && (state !== "ready" || locked))} />}
      </div>

      {state === "loading" && <p role="status" className="text-sm">Đang tải bộ nhập công thức…</p>}
      {state === "failed" && <p role="alert" className="text-sm text-danger">⚠ Không tải được bộ nhập công thức. Hãy dùng chế độ LaTeX hoặc thử lại.</p>}
      {/* Both stay mounted: caret and undo history survive a change of mode. */}
      <div ref={host} className={mode === "visual" ? "relative shrink-0" : "hidden"} />
      <div className={mode === "latex" ? "shrink-0" : "hidden"}>
      <textarea ref={text} aria-label="Mã LaTeX" aria-invalid={mode === "latex" && !!error} spellCheck={false} rows={expanded ? 8 : 3} value={source}
        role="combobox" aria-autocomplete="list" aria-expanded={!!hints} aria-controls="formula-hints" aria-activedescendant={hints ? `formula-hint-${hints.at}` : undefined}
        className="block w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm aria-[invalid=true]:border-danger"
        onChange={(e) => {
          change(e.target.value);
          show(e.target.value);
          showHints();
        }}
        onKeyDown={hintKeys} onClick={() => setHints(null)} onBlur={() => setHints(null)}
        onPaste={(e) => {
          const formulas = clipboardFormulas(e.clipboardData);
          if (formulas.length > 1) {
            e.preventDefault();
            return setProblem(MANY);
          }
          const inner = formulas[0] ?? undelimited(e.clipboardData.getData("text/plain"));
          if (inner === undefined) return;
          e.preventDefault();
          write(inner);
        }} />
        {hints && (
          <ul id="formula-hints" role="listbox" aria-label="Gợi ý lệnh" className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-border bg-surface">
            {hints.items.map((item, i) => (
              <li key={item.command} id={`formula-hint-${i}`} role="option" aria-selected={i === hints.at}
                className="flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm hover:bg-bg aria-selected:bg-bg aria-selected:text-portal"
                onMouseDown={(e) => { e.preventDefault(); takeHint(item); }}>
                <code className="font-mono">{item.command}</code><span className="text-muted">{item.name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {mode === "visual" && lossy && !broken && (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-warning">
          <span className="min-w-0 flex-1 basis-60">⚠ Ô trực quan không hiển thị đúng hết mã LaTeX này. Mã vẫn được giữ nguyên; hãy sửa ở chế độ LaTeX.</span>
          <Button variant="secondary" onClick={() => setLossy(false)}>Vẫn sửa trực quan (viết lại mã)</Button>
        </div>
      )}
      {mode === "visual" && grid && !locked && (
        <div role="group" aria-label="Hàng và cột" className="flex flex-wrap gap-1">
          {GRID.filter(([id]) => id.endsWith("Row") || id === "addRowAfter" || /matrix|cases/.test(grid)).map(([id, label]) => (
            <Button key={id} variant="secondary" onClick={() => command(id)}>{label}</Button>
          ))}
        </div>
      )}

      <div role="group" aria-label="Xem trước" className="shrink-0 rounded-lg border border-dashed border-border px-3 py-1">
        <p className="text-xs text-muted">{broken ? "Xem trước (công thức đúng gần nhất)" : "Xem trước trên trang"}</p>
        <div className={`formula-line min-h-7 ${expanded ? "text-xl" : ""}`}>
          {!ownLine && <span className="text-muted">Chữ </span>}
          {preview.trim() ? <Formula latex={preview.replace(/\\placeholder(\{\})?/g, "\\square ")} display={ownLine} /> : <span className="text-sm text-muted">(chưa có gì)</span>}
          {!ownLine && <span className="text-muted"> chữ</span>}
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-danger">⚠ {error}{broken && mode === "visual" && (locked ? " Hãy sửa ở chế độ LaTeX." : " Hãy xóa phần vừa nhập (Hoàn tác).")}</p>}

      <details className="shrink-0 text-xs text-muted max-sm:order-2 lg:order-2">
        <summary className="flex min-h-11 cursor-pointer items-center">Phím tắt</summary>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {SHORTCUTS.map(([keys, what]) => <div key={keys} className="contents"><dt className="font-mono">{keys}</dt><dd>{what}</dd></div>)}
        </dl>
      </details>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-surface py-2">
        {leaving ? (
          <>
            <p role="alert" className="text-sm">Bỏ những thay đổi ở công thức này?</p>
            <Button variant="danger" onClick={close}>Bỏ thay đổi</Button>
            <Button variant="secondary" autoFocus onClick={() => setLeaving(false)}>Sửa tiếp</Button>
          </>
        ) : (
          <>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="size-5" checked={ownLine} disabled={!canBlock} onChange={(e) => { setOwnLine(e.target.checked); setProblem(null); }} />
              Đặt riêng một dòng
            </label>
            <Button onClick={done}>Xong</Button>
            <Button variant="secondary" onClick={close}>Hủy</Button>
            <Button variant="secondary" disabled={!source.trim()} onClick={copy}>Chép LaTeX</Button>
            <span role="status" className="text-sm text-muted">{copied}</span>
          </>
        )}
      </div>
    </div>
  );
}
