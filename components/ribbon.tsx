"use client";

import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useEffect, useState } from "react";
import { DEFAULT_FONT, FONTS, PAPER, SIZES, type Look, type Paper } from "@/lib/doc-nodes";
import { blockAttributes, endWithParagraph, MAX_INDENT } from "@/lib/doc-schema";
import { FORMULA_GROUPS, matrixTemplate } from "@/lib/formula-templates";
import { draw } from "./formula-palette";
import { Popup } from "./popup";
import { inContainer } from "./rich-field";

export type DrawTool = "graph" | "plane" | "solid" | "variation";
export type RibbonActions = {
  /** Opens the formula panel, empty or with a template to fill. */
  formula: (template?: string) => void;
  picture: () => void;
  draw: (tool: DrawTool) => void;
};
type Tab = "home" | "insert" | "math" | "layout" | "table";

// One path each, on a grid of 24.
const ICONS = {
  undo: "M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2",
  redo: "m15 7 5 5-5 5M20 12H9a5 5 0 0 0 0 10h2",
  bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z",
  italic: "M10 5h7M7 19h7M14 5l-4 14",
  underline: "M7 4v7a5 5 0 0 0 10 0V4M6 20h12",
  strike: "M4 12h16M16.5 7.5C16 5.5 14 5 12 5c-2.500 0-4.500 1-4.500 3.500 0 1.500 1 2.500 2.500 3.500M7.500 16c.5 2 2.500 3 4.500 3 2.500 0 4.500-1.200 4.500-3.500 0-1.500-.5-2.500-1.500-3.500",
  color: "M6 16 12 4l6 12M8.200 12h7.600",
  highlight: "m14 4 6 6-8 8H7v-5zM4 21h7",
  clear: "M6 5h12M12 5l-2.500 9M4 19h7M15 15l5 5M20 15l-5 5",
  bullet: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  ordered: "M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 15.5c1-1.5 3-.5 2 1L4 19h3",
  outdent: "M4 5h16M11 10h9M11 14h9M4 19h16M7 9l-3 3 3 3",
  indent: "M4 5h16M11 10h9M11 14h9M4 19h16M4 9l3 3-3 3",
  left: "M4 6h16M4 12h10M4 18h13",
  center: "M4 6h16M7 12h10M5 18h14",
  right: "M4 6h16M10 12h10M7 18h13",
  justify: "M4 6h16M4 12h16M4 18h16",
  line: "M11 6h9M11 12h9M11 18h9M5 4v16M3 6.500 5 4l2 2.500M3 17.500 5 20l2-2.500",
  formula: "M5 20c3 0 3-3 4-8s1.5-8 5-8M7 11h7M14 14l6 6M20 14l-6 6",
  graph: "M4 4v16h16M7 16c3 0 3-9 6-9s3 5 6 5",
  picture: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M14 9a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  table: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14",
  plane: "M4 20 12 4l8 16zM12 4v16",
  solid: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.500l8 4.500 8-4.500M12 12v9",
  variation: "M4 5h16v14H4zM8 5v14M4 9h16M10 16.500l3-4 5 4",
  break: "M6 3v6h12V3M6 21v-6h12v6M3 12h3M9 12h2M13 12h2M18 12h3",
  rule: "M4 12h16",
  portrait: "M6 3h12v18H6z",
  landscape: "M3 6h18v12H3z",
  add: "M12 5v14M5 12h14",
  remove: "M6 6l12 12M18 6 6 18",
};
type IconName = keyof typeof ICONS;
const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
);

const BASE = "flex shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-bg aria-pressed:bg-portal/15 aria-pressed:text-portal aria-expanded:bg-bg disabled:cursor-not-allowed disabled:opacity-45";
const SMALL = `${BASE} size-9 pointer-coarse:size-11`;
const LARGE = `${BASE} h-[4.75rem] min-w-16 flex-col gap-1.5 px-2 text-xs leading-tight`;
const SELECT = "h-9 cursor-pointer rounded-md border border-border bg-surface px-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-45 pointer-coarse:h-11";

type ToolProps = { name: string; icon?: IconName; text?: React.ReactNode; run: () => void; pressed?: boolean; disabled?: boolean };
/** Small: an icon, named for screen readers and on hover. */
const Tool = ({ name, icon, text, run, pressed, disabled }: ToolProps) => (
  <button type="button" aria-label={name} title={name} aria-pressed={pressed} disabled={disabled} className={SMALL} onMouseDown={(e) => e.preventDefault() /* Keep the selection in the text. */} onClick={run}>
    {icon && <Icon name={icon} />}{text}
  </button>
);
/** Large: the icon above its name. */
const Big = ({ name, icon, run, pressed, disabled }: ToolProps & { icon: IconName }) => (
  <button type="button" aria-pressed={pressed} disabled={disabled} className={LARGE} onMouseDown={(e) => e.preventDefault()} onClick={run}>
    <Icon name={icon} size={26} /><span className="max-w-20">{name}</span>
  </button>
);
const Group = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div role="group" aria-label={name} className="flex shrink-0 flex-col justify-between border-r border-border px-2 last:border-0">
    <div className="flex h-[4.75rem] items-center gap-1 pointer-coarse:h-[5.75rem]">{children}</div>
    <div aria-hidden="true" className="pt-0.5 text-center text-[11px] text-muted">{name}</div>
  </div>
);
const Rows = ({ children }: { children: React.ReactNode }) => <div className="flex flex-col gap-1">{children}</div>;
const Row = ({ children }: { children: React.ReactNode }) => <div className="flex items-center gap-0.5">{children}</div>;

const COLORS: [string, string][] = [
  ["Đỏ", "#c00000"], ["Đỏ tươi", "#ff0000"], ["Cam", "#e36c09"], ["Vàng đậm", "#bf9000"], ["Lục", "#1d7a3a"], ["Lam ngọc", "#0b7566"],
  ["Xanh dương", "#1f5fbf"], ["Xanh đậm", "#1f3864"], ["Tím", "#7030a0"], ["Hồng", "#d6336c"], ["Xám", "#7f7f7f"], ["Xám đậm", "#404040"],
];
const PENS: [string, string][] = [["Vàng", "#fff200"], ["Lục", "#b6f09c"], ["Lam", "#a5e8f5"], ["Hồng", "#ffc2dd"], ["Cam", "#ffd59e"], ["Tím", "#dccbff"], ["Đỏ", "#ffb3b3"], ["Xám", "#d9d9d9"]];

function Swatches({ colors, none, pick }: { colors: [string, string][]; none: string; pick: (color: string | null) => void }) {
  return (
    <div className="p-1">
      <button type="button" className="mb-1 min-h-9 w-full cursor-pointer rounded-md px-2 text-left text-sm hover:bg-bg" onClick={() => pick(null)}>{none}</button>
      <div className="grid grid-cols-4 gap-1">
        {colors.map(([name, color]) => <button key={color} type="button" aria-label={name} title={name} className="size-9 cursor-pointer rounded-md border border-border" style={{ background: color }} onClick={() => pick(color)} />)}
      </div>
    </div>
  );
}

/** The size of a new table, chosen on a grid as in Word. */
function TableGrid({ pick }: { pick: (rows: number, cols: number) => void }) {
  const [size, setSize] = useState([0, 0]);
  return (
    <div className="p-1">
      <p aria-live="polite" className="pb-1 text-center text-sm">{size[0] ? `${size[0]} hàng × ${size[1]} cột` : "Chọn cỡ bảng"}</p>
      <div className="grid grid-cols-8 gap-1">
        {Array.from({ length: 48 }, (_, i) => {
          const [row, col] = [Math.floor(i / 8) + 1, (i % 8) + 1];
          return <button key={i} type="button" aria-label={`${row} hàng, ${col} cột`} onMouseEnter={() => setSize([row, col])} onFocus={() => setSize([row, col])} onClick={() => pick(row, col)}
            className={`size-6 cursor-pointer rounded-sm border ${row <= size[0] && col <= size[1] ? "border-portal bg-portal/25" : "border-border"}`} />;
        })}
      </div>
    </div>
  );
}

const templates = new Map(FORMULA_GROUPS.flatMap((g) => g.items.map(([name, shown, latex]) => [name, { shown, latex }] as const)));
/** What is reached for most, as MathType has it on its first bar. */
const STRUCTURES = [
  "Phân số", "Lũy thừa", "Chỉ số dưới", "Căn bậc hai", "Căn bậc n", "Giá trị tuyệt đối", "Vectơ", "Góc (mũ)",
  "Tích phân", "Tổng có cận", "Giới hạn", "Hàm log cơ số a", "Hệ hai phương trình", "Hoặc",
].flatMap((name) => { const found = templates.get(name); return found ? [{ name, ...found }] : []; });
STRUCTURES.push({ name: "Ma trận 2 × 2", latex: matrixTemplate("pmatrix", 2, 2), shown: "\\begin{pmatrix}\\square&\\square\\\\\\square&\\square\\end{pmatrix}" });

const SHEETS: [string, number, number][] = [["A4", 210, 297], ["A5", 148, 210], ["A3", 297, 420], ["Letter", 216, 279]];
const MARGINS: [string, Paper["margins"]][] = [
  ["Vừa (2 cm)", PAPER.margins], ["Hẹp (1,3 cm)", { top: 13, right: 13, bottom: 13, left: 13 }], ["Văn bản hành chính", { top: 20, right: 15, bottom: 20, left: 30 }], ["Rộng (3 cm)", { top: 30, right: 30, bottom: 30, left: 30 }],
];
const SIDES = [["top", "Trên"], ["bottom", "Dưới"], ["left", "Trái"], ["right", "Phải"]] as const;
export const sheetName = ({ width, height }: Paper) => SHEETS.find(([, w, h]) => w === Math.min(width, height) && h === Math.max(width, height))?.[0] ?? `${width} × ${height} mm`;

const TEXT_SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36, 48, 72];
const LINES: [string, number][] = [["1,0", 1], ["1,15", 1.15], ["1,3", 1.3], ["1,5", 1.5], ["2,0", 2]];
const STYLES: [value: string, name: string, look: string][] = [["paragraph", "Văn bản", ""], ["title", "Tiêu đề", "text-base font-bold"], ["1", "Mục 1", "text-[15px] font-bold"], ["2", "Mục 2", "text-sm font-bold"], ["3", "Mục 3", "text-sm font-bold italic"]];

export function Ribbon({ editor, paper, setPaper, busy, actions, file }: {
  editor: Editor | null; paper: Paper; setPaper: (paper: Paper) => void;
  /** A formula is being written: starting another would lose it. */
  busy: boolean; actions: RibbonActions; file: React.ReactNode;
}) {
  const [tab, setTab] = useState<Tab>("home");
  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      if (!editor || editor.isDestroyed) return null;
      const block = editor.isActive("title") ? "title" : ([1, 2, 3] as const).find((level) => editor.isActive("heading", { level })) ?? "paragraph";
      const picture = editor.isActive("picture");
      const { $from } = editor.state.selection;
      const attrs = $from.parent.attrs;
      const look = editor.getAttributes("textStyle") as Look;
      return {
        undo: editor.can().undo(), redo: editor.can().redo(),
        bold: editor.isActive("bold"), italic: editor.isActive("italic"), underline: editor.isActive("underline"), strike: editor.isActive("strike"),
        sub: editor.isActive("subscript"), sup: editor.isActive("superscript"),
        bullet: editor.isActive("bulletList"), ordered: editor.isActive("orderedList"),
        block: String(block), font: look.font ?? DEFAULT_FONT, size: look.size ?? SIZES[block === "paragraph" ? "text" : block], color: look.color ?? null, background: look.background ?? null,
        align: picture ? (editor.getAttributes("picture").textAlign ?? "center") : (attrs.textAlign ?? "left"),
        line: Number(attrs.lineHeight ?? 0), picture, table: editor.isActive("table"), contained: inContainer(editor),
      };
    },
  });

  // A new editor reports nothing until its next transaction: send an empty one.
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr);
  }, [editor]);

  const off = !state;
  const chain = () => editor!.chain().focus();
  const look = (attrs: Look) => chain().setMark("textStyle", attrs).run();
  const align = (to: "left" | "center" | "right" | "justify") => {
    if (state?.picture) chain().updateAttributes("picture", { textAlign: to === "left" || to === "right" ? to : null }).run();
    else chain().command(blockAttributes({ textAlign: to === "left" ? null : to })).run();
  };
  const indent = (step: 1 | -1) => {
    if (editor!.isActive("listItem")) return void (step > 0 ? chain().sinkListItem("listItem").run() : chain().liftListItem("listItem").run());
    const now = Number(editor!.state.selection.$from.parent.attrs.indent ?? 0);
    chain().command(blockAttributes({ indent: Math.min(Math.max(now + step, 0), MAX_INDENT) })).run();
  };
  const restyle = (value: string) => {
    if (value === "title") chain().setNode("title").run();
    else if (value === "paragraph") chain().setParagraph().run();
    else chain().setNode("heading", { level: Number(value) }).run();
  };
  const insert = (type: string) => chain().insertContent({ type }).command(endWithParagraph).run();

  const tabs: [Tab, string][] = [["home", "Trang đầu"], ["insert", "Chèn"], ["math", "Toán học"], ["layout", "Bố cục"], ...(state?.table ? [["table", "Bảng"] as [Tab, string]] : [])];
  const current = tabs.some(([t]) => t === tab) ? tab : "home";
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(tabs.findIndex(([t]) => t === current) + step + tabs.length) % tabs.length][0];
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  const formula = <Big name="Công thức" icon="formula" run={() => actions.formula()} disabled={off || busy} />;
  const table = (
    <Popup name="Chèn bảng" className={LARGE} disabled={off || state.contained} button={<><Icon name="table" size={26} />Bảng</>}>
      {(close) => <TableGrid pick={(rows, cols) => { close(); chain().insertTable({ rows, cols, withHeaderRow: false }).command(endWithParagraph).run(); }} />}
    </Popup>
  );
  const picture = <Big name={state?.picture ? "Sửa ảnh" : "Ảnh"} icon="picture" run={actions.picture} disabled={off} />;
  const drawings = (
    <>
      <Big name="Đồ thị" icon="graph" run={() => actions.draw("graph")} disabled={off} />
      <Big name="Hình phẳng" icon="plane" run={() => actions.draw("plane")} disabled={off} />
      <Big name="Hình không gian" icon="solid" run={() => actions.draw("solid")} disabled={off} />
      <Big name="Bảng biến thiên" icon="variation" run={() => actions.draw("variation")} disabled={off} />
    </>
  );
  const lineSelect = (
    <select aria-label="Giãn dòng" title="Giãn dòng" className={SELECT} disabled={off} value={state?.line || ""} onChange={(e) => chain().command(blockAttributes({ lineHeight: Number(e.target.value) || null })).run()}>
      <option value="">Dòng: tự động</option>
      {[...LINES, ...(state?.line && !LINES.some(([, v]) => v === state.line) ? [[String(state.line), state.line] as [string, number]] : [])].map(([name, value]) => <option key={value} value={value}>Dòng: {name}</option>)}
    </select>
  );
  const indents = (
    <>
      <Tool name="Giảm thụt lề" icon="outdent" disabled={off || state.table} run={() => indent(-1)} />
      <Tool name="Tăng thụt lề" icon="indent" disabled={off || state.table} run={() => indent(1)} />
    </>
  );
  const landscape = paper.width > paper.height;
  const turn = () => setPaper({ ...paper, width: paper.height, height: paper.width });
  const margin = MARGINS.find(([, m]) => SIDES.every(([side]) => m[side] === paper.margins[side]))?.[0] ?? "";

  return (
    <div className="min-w-0">
      <div className="flex items-end overflow-x-auto px-2">
        {file}
        <div role="tablist" aria-label="Thanh công cụ" className="flex" onKeyDown={move}>
          {tabs.map(([t, label]) => (
            <button key={t} type="button" role="tab" id={`tab-${t}`} aria-selected={t === current} aria-controls="ribbon" tabIndex={t === current ? 0 : -1}
              className="min-h-10 shrink-0 cursor-pointer whitespace-nowrap border-b-[3px] border-transparent px-3.5 text-sm font-medium hover:bg-bg aria-selected:border-portal aria-selected:font-semibold aria-selected:text-portal"
              onMouseDown={(e) => e.preventDefault()} onClick={() => setTab(t)}>{label}</button>
          ))}
        </div>
      </div>
      <div role="tabpanel" id="ribbon" aria-labelledby={`tab-${current}`} className="flex overflow-x-auto border-t border-border py-1.5">
        {current === "home" && (
          <>
            <Group name="Hoàn tác">
              <Rows>
                <Tool name="Hoàn tác (Ctrl+Z)" icon="undo" disabled={!state?.undo} run={() => chain().undo().run()} />
                <Tool name="Làm lại (Ctrl+Y)" icon="redo" disabled={!state?.redo} run={() => chain().redo().run()} />
              </Rows>
            </Group>
            <Group name="Phông chữ">
              <Rows>
                <Row>
                  <select aria-label="Phông chữ" title="Phông chữ" className={`${SELECT} w-44`} disabled={off} value={state?.font ?? DEFAULT_FONT} onChange={(e) => look({ font: e.target.value === DEFAULT_FONT ? null : e.target.value })}>
                    {[...new Set([...FONTS, state?.font ?? DEFAULT_FONT])].map((font) => <option key={font} style={{ fontFamily: `"${font}"` }}>{font}</option>)}
                  </select>
                  <select aria-label="Cỡ chữ" title="Cỡ chữ" className={`${SELECT} w-16`} disabled={off} value={state?.size ?? SIZES.text} onChange={(e) => look({ size: Number(e.target.value) })}>
                    {[...new Set([...TEXT_SIZES, state?.size ?? SIZES.text])].sort((a, b) => a - b).map((size) => <option key={size}>{size}</option>)}
                  </select>
                </Row>
                <Row>
                  <Tool name="Đậm (Ctrl+B)" icon="bold" pressed={state?.bold} disabled={off} run={() => chain().toggleBold().run()} />
                  <Tool name="Nghiêng (Ctrl+I)" icon="italic" pressed={state?.italic} disabled={off} run={() => chain().toggleItalic().run()} />
                  <Tool name="Gạch chân (Ctrl+U)" icon="underline" pressed={state?.underline} disabled={off} run={() => chain().toggleUnderline().run()} />
                  <Tool name="Gạch ngang" icon="strike" pressed={state?.strike} disabled={off} run={() => chain().toggleStrike().run()} />
                  <Tool name="Chỉ số dưới" text={<span className="text-sm">x<sub>2</sub></span>} pressed={state?.sub} disabled={off} run={() => chain().toggleSubscript().run()} />
                  <Tool name="Chỉ số trên" text={<span className="text-sm">x<sup>2</sup></span>} pressed={state?.sup} disabled={off} run={() => chain().toggleSuperscript().run()} />
                  <Popup name="Màu chữ" className={SMALL} disabled={off} button={<span className="flex flex-col items-center"><Icon name="color" size={16} /><span className="h-1 w-4 rounded-sm bg-text" style={{ background: state?.color ?? undefined }} /></span>}>
                    {(close) => <Swatches colors={COLORS} none="Màu mặc định" pick={(color) => { close(); look({ color }); }} />}
                  </Popup>
                  <Popup name="Tô nền chữ" className={SMALL} disabled={off} button={<span className="flex flex-col items-center"><Icon name="highlight" size={16} /><span className="h-1 w-4 rounded-sm border border-border" style={{ background: state?.background ?? undefined }} /></span>}>
                    {(close) => <Swatches colors={PENS} none="Không tô" pick={(background) => { close(); look({ background }); }} />}
                  </Popup>
                  <Tool name="Xóa định dạng chữ" icon="clear" disabled={off} run={() => chain().unsetAllMarks().run()} />
                </Row>
              </Rows>
            </Group>
            <Group name="Đoạn văn">
              <Rows>
                <Row>
                  <Tool name="Danh sách dấu chấm" icon="bullet" pressed={state?.bullet} disabled={off || state.table} run={() => chain().toggleBulletList().run()} />
                  <Tool name="Danh sách đánh số" icon="ordered" pressed={state?.ordered} disabled={off || state.table} run={() => chain().toggleOrderedList().run()} />
                  {indents}
                </Row>
                <Row>
                  <Tool name="Canh trái (Ctrl+Shift+L)" icon="left" pressed={state?.align === "left"} disabled={off} run={() => align("left")} />
                  <Tool name="Canh giữa (Ctrl+Shift+E)" icon="center" pressed={state?.align === "center"} disabled={off} run={() => align("center")} />
                  <Tool name="Canh phải (Ctrl+Shift+R)" icon="right" pressed={state?.align === "right"} disabled={off} run={() => align("right")} />
                  <Tool name="Canh đều (Ctrl+Shift+J)" icon="justify" pressed={state?.align === "justify"} disabled={off || state.picture} run={() => align("justify")} />
                </Row>
              </Rows>
            </Group>
            <Group name="Kiểu">
              {STYLES.map(([value, name, css]) => (
                <button key={value} type="button" aria-pressed={state?.block === value} disabled={off || state.contained} onMouseDown={(e) => e.preventDefault()} onClick={() => restyle(value)}
                  className={`${BASE} h-14 min-w-[4.5rem] whitespace-nowrap border border-border px-2 text-sm ${css}`}>{name}</button>
              ))}
            </Group>
            <Group name="Toán học">{formula}<Big name="Đồ thị" icon="graph" run={() => actions.draw("graph")} disabled={off} /></Group>
          </>
        )}
        {current === "insert" && (
          <>
            <Group name="Trang">
              <Big name="Ngắt trang" icon="break" disabled={off || state.contained} run={() => insert("pageBreak")} />
              <Big name="Đường kẻ ngang" icon="rule" disabled={off || state.contained} run={() => insert("horizontalRule")} />
            </Group>
            <Group name="Bảng và ảnh">{table}{picture}</Group>
            <Group name="Công thức">{formula}</Group>
            <Group name="Hình vẽ">{drawings}</Group>
          </>
        )}
        {current === "math" && (
          <>
            <Group name="Soạn (Alt+=)">{formula}</Group>
            <Group name="Chèn nhanh cấu trúc">
              <div className="grid grid-flow-col grid-rows-2 gap-1">
                {STRUCTURES.map(({ name, shown, latex }) => (
                  <button key={name} type="button" aria-label={name} title={name} disabled={off || busy} onMouseDown={(e) => e.preventDefault()} onClick={() => actions.formula(latex)}
                    className={`${BASE} h-9 min-w-12 overflow-hidden border border-border px-1.5 pointer-coarse:h-11`}>
                    <span aria-hidden="true" className="pointer-events-none text-[11px]" dangerouslySetInnerHTML={draw(shown)} />
                  </button>
                ))}
              </div>
            </Group>
            <Group name="Hình vẽ">{drawings}</Group>
          </>
        )}
        {current === "layout" && (
          <>
            <Group name="Khổ giấy">
              <Rows>
                <select aria-label="Khổ giấy" className={SELECT} value={sheetName(paper)} onChange={(e) => {
                  const [, short, long] = SHEETS.find(([name]) => name === e.target.value)!;
                  setPaper({ ...paper, width: landscape ? long : short, height: landscape ? short : long });
                }}>
                  {[...new Set([...SHEETS.map(([name]) => name), sheetName(paper)])].map((name) => <option key={name} disabled={!SHEETS.some(([n]) => n === name)}>{name}</option>)}
                </select>
                <span className="text-center text-xs text-muted">{paper.width} × {paper.height} mm</span>
              </Rows>
              <Big name="Dọc" icon="portrait" pressed={!landscape} run={() => landscape && turn()} />
              <Big name="Ngang" icon="landscape" pressed={landscape} run={() => !landscape && turn()} />
            </Group>
            <Group name="Lề trang (mm)">
              <Rows>
                <select aria-label="Lề trang" className={SELECT} value={margin} onChange={(e) => setPaper({ ...paper, margins: MARGINS.find(([name]) => name === e.target.value)![1] })}>
                  <option value="" disabled>Tùy chỉnh</option>
                  {MARGINS.map(([name]) => <option key={name}>{name}</option>)}
                </select>
                <Row>
                  {SIDES.map(([side, name]) => {
                    const most = Math.floor((side === "top" || side === "bottom" ? paper.height : paper.width) / 3);
                    return (
                      <label key={side} className="flex items-center gap-1 pr-1 text-xs">{name}
                        <input type="number" min={0} max={most} value={paper.margins[side]} className="h-9 w-14 rounded-md border border-border bg-surface px-1.5 text-sm"
                          onChange={(e) => setPaper({ ...paper, margins: { ...paper.margins, [side]: Math.min(Math.max(Math.round(Number(e.target.value)) || 0, 0), most) } })} />
                      </label>
                    );
                  })}
                </Row>
              </Rows>
            </Group>
            <Group name="Đoạn văn"><Rows>{lineSelect}<Row>{indents}</Row></Rows></Group>
            <Group name="Trang"><Big name="Ngắt trang" icon="break" disabled={off || state.contained} run={() => insert("pageBreak")} /></Group>
          </>
        )}
        {current === "table" && (
          <>
            <Group name="Hàng">
              <Big name="Thêm hàng trên" icon="add" run={() => chain().addRowBefore().run()} />
              <Big name="Thêm hàng dưới" icon="add" run={() => chain().addRowAfter().run()} />
              <Big name="Xóa hàng" icon="remove" run={() => chain().deleteRow().run()} />
            </Group>
            <Group name="Cột">
              <Big name="Thêm cột trái" icon="add" run={() => chain().addColumnBefore().run()} />
              <Big name="Thêm cột phải" icon="add" run={() => chain().addColumnAfter().run()} />
              <Big name="Xóa cột" icon="remove" run={() => chain().deleteColumn().run()} />
            </Group>
            <Group name="Bảng">
              <Big name="Hàng tiêu đề" icon="table" run={() => chain().toggleHeaderRow().run()} />
              <Big name="Xóa bảng" icon="remove" run={() => chain().deleteTable().run()} />
            </Group>
          </>
        )}
      </div>
    </div>
  );
}
