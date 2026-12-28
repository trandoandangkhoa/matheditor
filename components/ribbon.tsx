"use client";

import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useEffect } from "react";
import { endWithParagraph } from "@/lib/question-schema";
import { inContainer } from "./rich-field";

export type Tab = "home" | "insert" | "question" | "table";
export type DrawTool = "graph" | "plane" | "solid" | "variation";
export type RibbonActions = {
  formula: () => void;
  picture: () => void;
  draw: (tool: DrawTool) => void;
  /** Absent when the question type has no options or statements. */
  addOption?: () => void;
  reorder?: () => void;
  reordering: boolean;
  solution: () => void;
  guide?: () => void;
};

// Icons of the design, one path each.
const ICONS = {
  undo: "M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2",
  redo: "m15 7 5 5-5 5M20 12H9a5 5 0 0 0 0 10h2",
  bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z",
  italic: "M10 5h7M7 19h7M14 5l-4 14",
  underline: "M7 4v7a5 5 0 0 0 10 0V4M6 20h12",
  bullet: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  ordered: "M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 15.5c1-1.5 3-.5 2 1L4 19h3",
  left: "M4 6h16M4 12h10M4 18h13",
  center: "M4 6h16M7 12h10M5 18h14",
  right: "M4 6h16M10 12h10M7 18h13",
  formula: "M5 20c3 0 3-3 4-8s1.5-8 5-8M7 11h7M14 14l6 6M20 14l-6 6",
  graph: "M4 4v16h16M7 16c3 0 3-9 6-9s3 5 6 5",
  picture: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M14 9a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  table: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14",
  plane: "M4 20 12 4l8 16zM12 4v16",
  solid: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  variation: "M4 5h16v14H4zM8 5v14M4 9h16M10 16.5l3-4 5 4",
  add: "M12 5v14M5 12h14",
  text: "M5 6h14M12 6v13",
  remove: "M6 6l12 12M18 6 6 18",
};

/**
 * With `label`, the icon stands above the name; a phone has room for one of them: the name, or the icon where
 * `label` is "icon" (one that no other button has). Without `label` the name is for screen readers.
 */
function Tool({ name, icon, text, label, run, pressed, disabled }: { name: string; icon?: keyof typeof ICONS; text?: React.ReactNode; label?: boolean | "icon"; run: () => void; pressed?: boolean; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label ? undefined : name} title={name} aria-pressed={pressed} disabled={disabled}
      className={`flex shrink-0 cursor-pointer flex-col items-center justify-center gap-1 whitespace-nowrap rounded-md text-[13px] leading-tight hover:bg-bg aria-pressed:bg-bg aria-pressed:text-portal aria-pressed:outline aria-pressed:outline-1 disabled:cursor-not-allowed disabled:opacity-55 ${label ? `min-h-11 px-2.5 sm:h-16 sm:min-w-20 ${label === "icon" ? "min-w-11" : "min-w-20"}` : "size-11"}`}
      onMouseDown={(e) => e.preventDefault()} // Keep the selection in the field.
      onClick={run}>
      {icon && <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={label === true ? "max-sm:hidden" : ""}><path d={ICONS[icon]} /></svg>}
      {text}
      {label && <span className={label === "icon" ? "max-sm:sr-only" : ""}>{name}</span>}
    </button>
  );
}

const Group = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div role="group" aria-label={name} className="flex shrink-0 flex-col justify-between gap-0.5 border-r border-border px-2 last:border-0">
    <div className="flex items-center gap-0.5 sm:min-h-16 sm:flex-wrap">{children}</div>
    <div aria-hidden="true" className="text-center text-xs text-muted max-sm:hidden">{name}</div>
  </div>
);

/** One ribbon for the whole question: it acts on the field last focused. */
export function Ribbon({ editor, tab, setTab, actions }: { editor: Editor | null; tab: Tab; setTab: (tab: Tab) => void; actions: RibbonActions }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      if (!editor || editor.isDestroyed) return null;
      const table = editor.isActive("table");
      const $from = editor.state.selection.$from;
      const grid = table ? Array.from({ length: $from.depth }, (_, i) => $from.node(i + 1)).find((n) => n.type.name === "table") : undefined;
      return {
        undo: editor.can().undo(),
        redo: editor.can().redo(),
        bold: editor.isActive("bold"),
        italic: editor.isActive("italic"),
        underline: editor.isActive("underline"),
        sub: editor.isActive("subscript"),
        sup: editor.isActive("superscript"),
        bullet: editor.isActive("bulletList"),
        ordered: editor.isActive("orderedList"),
        center: editor.isActive({ textAlign: "center" }),
        right: editor.isActive({ textAlign: "right" }),
        table,
        contained: inContainer(editor),
        header: grid?.firstChild?.firstChild?.type.name === "tableHeader",
        centered: grid?.attrs.align === "center",
        // The API's limits: 50 rows under a header, 20 cells in a row.
        fullRows: (grid?.childCount ?? 0) >= 50,
        fullColumns: (grid?.firstChild?.childCount ?? 0) >= 20,
      };
    },
  });

  // A newly chosen field reports nothing until its next transaction: send an empty one.
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr);
  }, [editor]);

  const chain = () => editor!.chain().focus();
  const off = !state;
  const tabs: [Tab, string][] = [["home", "Trang đầu"], ["insert", "Chèn"], ["question", "Câu hỏi"], ...(state?.table ? [["table", "Bảng"] as [Tab, string]] : [])];
  const current = tabs.some(([t]) => t === tab) ? tab : "home";

  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (tabs.findIndex(([t]) => t === current) + step + tabs.length) % tabs.length;
    setTab(tabs[next][0]);
    (e.currentTarget.children[next] as HTMLElement).focus();
  };

  const formula = <Tool label="icon" name="Công thức" icon="formula" run={actions.formula} disabled={off} />;
  const picture = <Tool label="icon" name={current === "insert" ? "Ảnh từ máy" : "Ảnh"} icon="picture" run={actions.picture} disabled={off} />;
  const table = <Tool label="icon" name="Bảng" icon="table" disabled={off || state.contained} run={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).command(endWithParagraph).run()} />;
  const drawing = (tool: DrawTool, name: string, icon: keyof typeof ICONS) => <Tool label="icon" name={name} icon={icon} run={() => actions.draw(tool)} disabled={off} />;

  return (
    <div className="min-w-0">
      <div role="tablist" aria-label="Công cụ soạn câu hỏi" className="flex overflow-x-auto border-b border-border" onKeyDown={move}>
        {tabs.map(([t, label]) => (
          <button key={t} type="button" role="tab" id={`tab-${t}`} aria-selected={t === current} aria-controls="ribbon" tabIndex={t === current ? 0 : -1}
            className="min-h-11 shrink-0 cursor-pointer border-b-[3px] border-transparent px-4 text-[15px] font-semibold aria-selected:border-portal aria-selected:text-portal"
            onMouseDown={(e) => e.preventDefault()} onClick={() => setTab(t)}>{label}</button>
        ))}
      </div>
      <div role="tabpanel" id="ribbon" aria-labelledby={`tab-${current}`} className="flex gap-y-2 overflow-x-auto py-1 sm:flex-wrap">
        {current === "home" && (
          <>
            <Group name="Hoàn tác">
              <Tool name="Hoàn tác (Ctrl+Z)" icon="undo" disabled={!state?.undo} run={() => chain().undo().run()} />
              <Tool name="Làm lại (Ctrl+Y)" icon="redo" disabled={!state?.redo} run={() => chain().redo().run()} />
            </Group>
            <Group name="Chữ">
              <Tool name="Đậm (Ctrl+B)" icon="bold" pressed={state?.bold} disabled={off} run={() => chain().toggleBold().run()} />
              <Tool name="Nghiêng (Ctrl+I)" icon="italic" pressed={state?.italic} disabled={off} run={() => chain().toggleItalic().run()} />
              <Tool name="Gạch chân (Ctrl+U)" icon="underline" pressed={state?.underline} disabled={off} run={() => chain().toggleUnderline().run()} />
              <Tool name="Chỉ số dưới" text={<span>x<sub>2</sub></span>} pressed={state?.sub} disabled={off} run={() => chain().toggleSubscript().run()} />
              <Tool name="Chỉ số trên" text={<span>x<sup>2</sup></span>} pressed={state?.sup} disabled={off} run={() => chain().toggleSuperscript().run()} />
            </Group>
            <Group name="Đoạn văn">
              <Tool name="Danh sách dấu chấm" icon="bullet" pressed={state?.bullet} disabled={off || state.table} run={() => chain().toggleBulletList().run()} />
              <Tool name="Danh sách đánh số" icon="ordered" pressed={state?.ordered} disabled={off || state.table} run={() => chain().toggleOrderedList().run()} />
              <Tool name="Canh trái" icon="left" pressed={!!state && !state.center && !state.right} disabled={off || state.contained} run={() => chain().updateAttributes("paragraph", { textAlign: null }).run()} />
              <Tool name="Canh giữa" icon="center" pressed={state?.center} disabled={off || state.contained} run={() => chain().updateAttributes("paragraph", { textAlign: "center" }).run()} />
              <Tool name="Canh phải" icon="right" pressed={state?.right} disabled={off || state.contained} run={() => chain().updateAttributes("paragraph", { textAlign: "right" }).run()} />
            </Group>
            <Group name="Chèn">{formula}{drawing("plane", "Hình và đồ thị", "graph")}{picture}{table}</Group>
          </>
        )}
        {current === "insert" && (
          <>
            <Group name="Toán học">
              {formula}
              {drawing("graph", "Đồ thị hàm số", "graph")}
              {drawing("plane", "Hình phẳng", "plane")}
              {drawing("solid", "Hình không gian", "solid")}
            </Group>
            <Group name="Khác">
              {picture}
              {table}
              {drawing("variation", "Bảng biến thiên", "variation")}
            </Group>
          </>
        )}
        {current === "question" && (
          <>
            <Group name="Phương án">
              <Tool label name="Thêm phương án" icon="add" disabled={!actions.addOption} run={() => actions.addOption?.()} />
              <Tool label name="Đổi thứ tự" icon="ordered" pressed={actions.reordering} disabled={!actions.reorder} run={() => actions.reorder?.()} />
            </Group>
            <Group name="Nội dung thêm">
              <Tool label name="Lời giải" icon="text" run={actions.solution} />
              <Tool label name="Hướng dẫn chấm" icon="bullet" disabled={!actions.guide} run={() => actions.guide?.()} />
            </Group>
          </>
        )}
        {current === "table" && state && (
          <>
            <Group name="Hàng">
              <Tool label name="Thêm hàng trên" icon="add" disabled={state.fullRows} run={() => chain().addRowBefore().run()} />
              <Tool label name="Thêm hàng dưới" icon="add" disabled={state.fullRows} run={() => chain().addRowAfter().run()} />
              <Tool label name="Xóa hàng" icon="remove" run={() => chain().deleteRow().run()} />
            </Group>
            <Group name="Cột">
              <Tool label name="Thêm cột trái" icon="add" disabled={state.fullColumns} run={() => chain().addColumnBefore().run()} />
              <Tool label name="Thêm cột phải" icon="add" disabled={state.fullColumns} run={() => chain().addColumnAfter().run()} />
              <Tool label name="Xóa cột" icon="remove" run={() => chain().deleteColumn().run()} />
            </Group>
            <Group name="Bảng">
              <Tool label name="Hàng đầu là tiêu đề" icon="table" pressed={state.header} run={() => chain().toggleHeaderRow().run()} />
              <Tool label name="Canh giữa ô" icon="center" pressed={state.centered} run={() => chain().updateAttributes("table", { align: state.centered ? null : "center" }).run()} />
              <Tool label name="Xóa bảng" icon="remove" run={() => chain().deleteTable().run()} />
            </Group>
          </>
        )}
      </div>
    </div>
  );
}
