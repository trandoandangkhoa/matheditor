"use client";

import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { useEditorState } from "@tiptap/react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { PAPER, type DocNode, type Paper } from "@/lib/doc-nodes";
import { endWithParagraph, pictureUrls } from "@/lib/doc-schema";
import { UnreadableFile } from "@/lib/docx-read";
import { errorMessage } from "@/lib/messages";
import { SAMPLE, SAMPLE_TITLE } from "@/lib/sample-doc";
import { uploadDrawing } from "@/lib/upload-picture";
import { LAST, remember, useSaving, type Doc, type SaveState } from "@/lib/use-saving";
import { useUnsavedWarning } from "@/lib/use-unsaved";
import { openWord, saveWord } from "@/lib/word-file";
import { stepPast, useFormulaPanel } from "./formula-panel";
import { PIXELS, repaginate } from "./pages";
import { PictureDialog, type PictureAttrs } from "./picture-dialog";
import { Entries, Popup } from "./popup";
import { Ribbon, sheetName, type DrawTool } from "./ribbon";
import { blockPos, RichField, type FieldHandlers, type PictureTarget } from "./rich-field";
import type { DrawingDialogProps } from "./solid-dialog";
import { Alert, Button, Modal } from "./ui";

// The drawing tools are loaded only when one is opened.
const DIALOGS = {
  plane: dynamic(() => import("./plane-dialog").then((m) => m.PlaneDialog), { ssr: false }),
  solid: dynamic(() => import("./solid-dialog").then((m) => m.SolidDialog), { ssr: false }),
  variation: dynamic(() => import("./variation-dialog").then((m) => m.VariationDialog), { ssr: false }),
};
type Drawing = keyof typeof DIALOGS;
/** The dialog a picture was drawn with. */
const drawnWith = (node?: Node) => {
  const kind = node?.attrs.drawing?.kind;
  return typeof kind === "string" && Object.hasOwn(DIALOGS, kind) ? (kind as Drawing) : undefined;
};

type Notice = { tone: "warning" | "danger" | "success"; title: string; lines?: string[] };
/** `fresh`: made just now from something, so it is stored without waiting for a change. */
type Start = { doc: Doc; fresh?: boolean; notice?: Notice };
const NAMELESS = "Tài liệu chưa đặt tên";
const make = (over: Partial<Doc> = {}): Doc => ({ id: crypto.randomUUID(), title: "", content: { type: "doc", content: [{ type: "paragraph" }] }, paper: PAPER, row_version: 0, ...over });
const listed = () => api<{ items: { id: string; title: string; updated_at: string }[] }>("documents").then((r) => r.items);

async function first(): Promise<Start> {
  let last: string | null = null;
  try {
    last = localStorage.getItem(LAST);
  } catch {
    // Private window.
  }
  if (last) {
    try {
      return { doc: await api<Doc>(`documents/${last}`) };
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
    }
  }
  const [newest] = await listed();
  if (newest) return { doc: await api<Doc>(`documents/${newest.id}`) };
  return { doc: make({ title: SAMPLE_TITLE, content: SAMPLE }) };
}

/** The whole page: the document open last, or the sample on a first visit. */
export function Writer() {
  const [start, setStart] = useState<Start | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    first().then(setStart, (error) => {
      console.error(error);
      setFailed(true);
    });
  }, []);
  if (start) return <Desk key={start.doc.id + start.doc.row_version} {...start} open={setStart} />;
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      {failed ? (
        <div className="flex max-w-lg flex-col items-start gap-3">
          <Alert>Không mở được nơi lưu tài liệu của trình duyệt. Nếu trang này đang mở ở tab khác, hãy đóng tab đó rồi thử lại. Cửa sổ ẩn danh có thể không cho lưu.</Alert>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => location.reload()}>Thử lại</Button>
            <Button variant="secondary" onClick={() => setStart({ doc: make() })}>Soạn mà không lưu</Button>
          </div>
        </div>
      ) : <p role="status" className="text-muted">Đang mở tài liệu…</p>}
    </main>
  );
}

const SAVED: Record<SaveState, string> = { saved: "Đã lưu trên máy này", waiting: "Đang chờ lưu…", saving: "Đang lưu…", failed: "⚠ Chưa lưu được", conflict: "⚠ Đã dừng lưu" };
const ZOOMS = [50, 75, 90, 100, 110, 125, 150, 200];
const NARROW = "(max-width: 640px)";

function Desk({ doc, fresh = false, notice: told, open }: Start & { open: (start: Start) => void }) {
  const [title, setTitle] = useState(doc.title);
  const [paper, setPaperState] = useState<Paper>(doc.paper);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [notice, setNotice] = useState<Notice | null>(told ?? null);
  const [working, setWorking] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [pages, setPages] = useState(1);
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches);
  const [picture, setPicture] = useState<(PictureTarget & { drawing?: Drawing; graph?: boolean }) | null>(null);
  const formula = useFormulaPanel();
  const input = useRef<HTMLInputElement>(null);

  const read = () => (editor && !editor.isDestroyed ? { title, content: editor.getJSON() as DocNode, paper } : null);
  const { state, changed, flush } = useSaving({ id: doc.id, version: doc.row_version, fresh, read });
  useUnsavedWarning(state !== "saved" || formula.isOpen || !!picture);

  useEffect(() => {
    const query = matchMedia(NARROW);
    const follow = () => setNarrow(query.matches);
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, []);
  // The name the browser gives a printed file.
  useEffect(() => {
    document.title = title.trim() || NAMELESS;
  }, [title]);

  // The sheets are drawn by the editor, outside of React.
  const sheet = useRef<Paper | null>(null);
  useEffect(() => {
    sheet.current = narrow ? null : paper;
    if (editor && !editor.isDestroyed) repaginate(editor.view);
  }, [editor, paper, narrow]);
  const pagesOf = useCallback(() => sheet.current, []);

  const setPaper = (next: Paper) => {
    setPaperState(next);
    changed();
  };

  const run = async (name: string, work: () => Promise<void>) => {
    setWorking(name);
    setNotice(null);
    try {
      await work();
    } catch (error) {
      if (!(error instanceof UnreadableFile)) console.error(error);
      setNotice({ tone: "danger", title: error instanceof UnreadableFile ? error.message : errorMessage(error) });
    } finally {
      setWorking("");
    }
  };
  /** Another document on the desk; what is on it now is stored first. */
  const leave = async (next: () => Promise<Start> | Start) => {
    if (formula.isOpen && !confirm("Công thức đang soạn chưa bấm Xong sẽ bị bỏ. Tiếp tục?")) return;
    if (!(await flush()) && !confirm("Tài liệu này có thay đổi chưa lưu được. Bỏ các thay đổi đó?")) return;
    open(await next());
  };
  const take = (file?: File) => file && run("open", () => leave(async () => {
    const { notes, ...found } = await openWord(file).catch((error) => {
      throw error instanceof UnreadableFile || error instanceof ApiError ? error : new UnreadableFile("Không đọc được tệp này. Hãy mở tệp bằng Word, lưu lại thành .docx rồi thử lại.");
    });
    return { doc: make(found), fresh: true, notice: notes.length ? { tone: "warning", title: "Hãy so lại với tệp gốc", lines: notes } : undefined };
  }));
  const word = () => run("word", async () => {
    const { name, notes } = await saveWord(title.trim() || NAMELESS, editor!.getJSON() as DocNode, paper);
    setNotice(notes.length ? { tone: "warning", title: `Đã tạo ${name}. Cần xem lại trong Word:`, lines: notes } : { tone: "success", title: `Đã tạo ${name}.` });
  });
  const print = () => run("print", async () => {
    // A picture still on its way would leave a hole on paper. One that never comes does not hold up the rest.
    const pictures = [...document.querySelectorAll<HTMLImageElement>(".paper img")].map((image) => image.decode().catch(() => {}));
    await Promise.race([Promise.all([document.fonts.ready, ...pictures]), new Promise((resolve) => setTimeout(resolve, 10_000))]);
    window.print();
  });
  const copy = () => run("copy", () => leave(() => ({ doc: make({ title: `${title.trim() || NAMELESS} (bản sao)`, content: editor!.getJSON() as DocNode, paper }), fresh: true })));

  const handlers: FieldHandlers = {
    ready: setEditor,
    gone: (gone) => {
      setEditor((e) => (e === gone ? null : e));
      formula.gone(gone);
    },
    formula: formula.open,
    picture: (_, where) => setPicture({ ...where, drawing: drawnWith(where.node) }),
    pasted: (text) => setNotice(text ? { tone: "warning", title: "Kiểm tra lại phần vừa dán", lines: [text] } : null),
  };
  const place = (attrs: Record<string, unknown>) => {
    const { pos, node } = picture!;
    if (node) editor!.view.dispatch(editor!.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }));
    else editor!.chain().insertContentAt(pos, { type: "picture", attrs }).command(endWithParagraph).run();
  };
  const insertPicture = (attrs: PictureAttrs) => {
    // Another file is no longer the figure that was drawn.
    place({ ...attrs, ...(picture!.node && attrs.file_id !== picture!.node.attrs.file_id ? { drawing: null } : {}) });
    setPicture(null);
  };
  /** Throws when the picture cannot be stored, so that the dialog stays open with its work. */
  const insertDrawing: DrawingDialogProps["insert"] = async ({ png, drawing, alt, caption, width_hint }) => {
    const { file_id, url } = await uploadDrawing(png);
    pictureUrls.set(file_id, url);
    place({ file_id, url, alt, caption: caption ?? null, width_hint, drawing });
    stepPast(editor!);
  };
  /** The picture chosen in the text, if any: a touch screen has no double click. */
  const chosen = () => {
    const { selection } = editor!.state;
    return selection instanceof NodeSelection && selection.node.type.name === "picture" ? { pos: selection.from, node: selection.node } : null;
  };
  const drawTool = (tool: DrawTool) => {
    const drawing = tool === "graph" ? "plane" : tool;
    const now = chosen();
    setPicture({ ...(now && drawnWith(now.node) === drawing ? now : { pos: blockPos(editor!) }), drawing, graph: tool === "graph" });
  };
  const DrawingDialog = picture?.drawing && DIALOGS[picture.drawing];

  const keys = (e: React.KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const act = { s: () => void flush(), p: () => void print(), o: () => setChoosing(true) }[e.key.toLowerCase()];
    if (!act) return;
    e.preventDefault();
    act();
  };
  const { margins } = paper;
  const file = (
    <Popup name="Tệp" className="min-h-10 shrink-0 cursor-pointer rounded-t-md bg-portal px-4 text-sm font-semibold text-surface hover:brightness-110" button="Tệp">
      {(close) => <Entries close={close} entries={[
        { name: "Tài liệu mới", run: () => run("new", () => leave(() => ({ doc: make() }))) },
        { name: "Mở tài liệu đã lưu…", keys: "Ctrl+O", run: () => setChoosing(true) },
        { name: "Mở tệp Word (.docx)…", run: () => input.current?.click() },
        { name: "Tạo bản sao", run: copy, disabled: !editor },
        null,
        { name: "Tải về Word (.docx)", run: word, disabled: !editor },
        { name: "In hoặc lưu PDF", keys: "Ctrl+P", run: print },
        null,
        { name: "Mở tài liệu mẫu", run: () => run("sample", () => leave(() => ({ doc: make({ title: SAMPLE_TITLE, content: SAMPLE }) }))) },
      ]} />}
    </Popup>
  );

  return (
    <div className="flex h-dvh flex-col print:block print:h-auto" onKeyDown={keys}
      // A file dropped beside the text would make the browser leave the page.
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        if (e.defaultPrevented) return;
        e.preventDefault();
        take([...e.dataTransfer.files].find((f) => /\.docx?$/i.test(f.name)));
      }}>
      <style>{`@page { size: ${paper.width}mm ${paper.height}mm; margin: ${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm; }`}</style>
      <header className="relative z-20 shrink-0 border-b border-border bg-surface print:hidden">
        <div className="flex items-center gap-2 px-3 pt-2 pb-1">
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-md bg-portal font-serif text-lg italic text-surface">∑</span>
          <input aria-label="Tên tài liệu" value={title} placeholder={NAMELESS} maxLength={200} onChange={(e) => { setTitle(e.target.value); changed(); }}
            className="h-9 w-72 min-w-0 flex-1 truncate rounded-md border border-transparent bg-transparent px-2 font-semibold hover:border-border sm:flex-none" />
          <span role="status" className={`flex-1 truncate text-xs max-sm:hidden ${state === "failed" || state === "conflict" ? "text-danger" : "text-muted"}`} title="Mọi thứ bạn soạn chỉ nằm trong trình duyệt này, không gửi đi đâu.">{SAVED[state]}</span>
          <Button variant="secondary" className="min-h-9 shrink-0 whitespace-nowrap py-1 max-sm:hidden" busy={working === "open"} onClick={() => input.current?.click()}>Mở Word</Button>
          <Button className="min-h-9 shrink-0 whitespace-nowrap py-1" busy={working === "word"} disabled={!editor} onClick={word}>Tải Word</Button>
        </div>
        <input ref={input} type="file" accept=".docx" className="hidden" aria-label="Tệp Word" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
        <Ribbon editor={editor} paper={paper} setPaper={setPaper} busy={formula.isOpen} file={file} actions={{
          formula: (template) => formula.open(editor!, editor!.state.selection.to, undefined, template),
          picture: () => setPicture(chosen() ?? { pos: blockPos(editor!) }),
          draw: drawTool,
        }} />
        {(state === "failed" || state === "conflict") && (
          <div className="px-3 pb-2">
            <Alert>
              <span className="inline-flex flex-wrap items-center gap-2">
                {state === "conflict" ? "Tài liệu này vừa được sửa ở tab khác nên đã dừng lưu để không ghi đè." : "Trình duyệt chưa lưu được tài liệu, có thể do hết chỗ. Hãy tải về Word để giữ bài."}
                {state === "conflict" ? <Button variant="secondary" onClick={() => run("copy", async () => open({ doc: make({ title: `${title.trim() || NAMELESS} (bản sao)`, content: editor!.getJSON() as DocNode, paper }), fresh: true }))}>Lưu bài này thành bản sao</Button>
                  : <Button variant="secondary" onClick={() => void flush()}>Thử lưu lại</Button>}
              </span>
            </Alert>
          </div>
        )}
        {notice && (
          <div className="max-h-48 overflow-y-auto px-3 pb-2">
            <Alert tone={notice.tone}>
              <b>{notice.title}</b>
              {notice.lines && <ul className="list-disc pl-6">{notice.lines.map((line) => <li key={line}>{line}</li>)}</ul>}
              <Button variant="ghost" className="min-h-9 py-1" onClick={() => setNotice(null)}>Đóng</Button>
            </Alert>
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1 max-lg:flex-col print:block">
        {editor && !formula.isOpen && <Outline editor={editor} />}
        <main className="desk min-w-0 flex-1 overflow-auto print:overflow-visible">
          <div className="paper" style={{
            zoom: narrow ? undefined : zoom / 100,
            "--width": `${paper.width * PIXELS}px`, "--height": `${paper.height * PIXELS}px`,
            "--top": `${margins.top * PIXELS}px`, "--right": `${margins.right * PIXELS}px`, "--bottom": `${margins.bottom * PIXELS}px`, "--left": `${margins.left * PIXELS}px`,
          } as React.CSSProperties}
            // Below the last line of a sheet the text goes on at its end.
            onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); editor?.commands.focus("end"); } }}>
            <RichField label="Nội dung tài liệu" content={doc.content} onChange={changed} handlers={handlers} paper={pagesOf} counted={setPages} />
          </div>
        </main>
        {/* Beside the page, as a window of MathType; above it where there is no room beside. */}
        {formula.view && <aside className="relative shrink-0 bg-surface p-2 max-lg:order-first lg:w-[29rem] lg:border-l lg:border-border lg:[&>div:not([data-formula-expanded])]:h-full lg:[&>div:not([data-formula-expanded])]:max-h-full print:hidden">{formula.view}</aside>}
      </div>

      <footer className="flex shrink-0 items-center gap-4 border-t border-border bg-surface px-3 text-xs text-muted print:hidden">
        {!narrow && <span>{pages} trang</span>}
        {editor && <Words editor={editor} />}
        <span className="max-sm:hidden">{sheetName(paper)}, {paper.width > paper.height ? "ngang" : "dọc"}</span>
        <span className="sm:hidden">{SAVED[state]}</span>
        <label className="ml-auto flex items-center gap-2 py-1 max-sm:hidden">Thu phóng
          <select value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="h-7 cursor-pointer rounded border border-border bg-surface px-1">
            {ZOOMS.map((z) => <option key={z} value={z}>{z}%</option>)}
          </select>
        </label>
      </footer>

      {picture && !picture.drawing && (
        <PictureDialog initial={picture.node?.attrs} file={picture.file} done={insertPicture} close={() => setPicture(null)} remove={() => {
          editor!.view.dispatch(editor!.state.tr.delete(picture.pos, picture.pos + picture.node!.nodeSize));
          setPicture(null);
        }} />
      )}
      {DrawingDialog && (
        <DrawingDialog graph={picture.graph} insert={insertDrawing} close={() => setPicture(null)}
          initial={picture.node && { drawing: picture.node.attrs.drawing, alt: picture.node.attrs.alt, caption: picture.node.attrs.caption ?? undefined, width_hint: picture.node.attrs.width_hint ?? undefined }} />
      )}
      {choosing && <Shelf current={doc.id} close={() => setChoosing(false)} pick={(id) => {
        setChoosing(false);
        if (id !== doc.id) void run("open", () => leave(async () => {
          const found = await api<Doc>(`documents/${id}`);
          remember(id);
          return { doc: found };
        }));
      }} />}
    </div>
  );
}

/** The headings, to jump to. */
function Outline({ editor }: { editor: Editor }) {
  const headings = useEditorState({
    editor,
    selector: ({ editor }) => {
      const found: { pos: number; level: number; text: string }[] = [];
      editor.state.doc.forEach((node, pos) => {
        if (node.type.name === "heading" && node.content.size) found.push({ pos, level: node.attrs.level, text: node.textBetween(0, node.content.size, " ", (leaf) => leaf.attrs.latex ?? " ") });
      });
      return found;
    },
  });
  if (!headings.length) return null;
  return (
    <nav aria-label="Dàn ý" className="w-56 shrink-0 overflow-y-auto border-r border-border bg-surface p-3 text-sm max-xl:hidden print:hidden">
      <p className="pb-2 text-xs font-semibold text-muted">Dàn ý</p>
      {headings.map(({ pos, level, text }) => (
        <button key={pos} type="button" style={{ paddingLeft: level * 12 - 4 }} className="block min-h-8 w-full cursor-pointer truncate rounded-md pr-2 text-left hover:bg-bg" title={text}
          onClick={() => {
            editor.chain().focus(pos + 1).run();
            (editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({ block: "start" });
          }}>{text}</button>
      ))}
    </nav>
  );
}

function Words({ editor }: { editor: Editor }) {
  const count = useEditorState({ editor, selector: ({ editor }) => editor.state.doc.textBetween(0, editor.state.doc.content.size, " ", " ").split(/\s+/).filter(Boolean).length });
  return <span>{count.toLocaleString("vi-VN")} từ</span>;
}

/** The documents kept in this browser. */
function Shelf({ current, pick, close }: { current: string; pick: (id: string) => void; close: () => void }) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof listed>> | null>(null);
  const [failure, setFailure] = useState("");
  const load = () => listed().then(setItems, (error) => setFailure(errorMessage(error)));
  useEffect(() => void load(), []);
  const remove = (id: string, title: string) => confirm(`Xóa "${title}"? Không lấy lại được.`)
    && api(`documents/${id}`, { method: "DELETE" }).then(load, (error) => setFailure(errorMessage(error)));
  return (
    <Modal open title="Tài liệu đã lưu trên máy này" onClose={close}>
      {failure && <Alert>{failure}</Alert>}
      {!items && !failure && <p role="status">Đang tải…</p>}
      {items?.length === 0 && <p className="text-muted">Chưa có tài liệu nào được lưu.</p>}
      <ul className="divide-y divide-border">
        {items?.map(({ id, title, updated_at }) => (
          <li key={id} className="flex items-center gap-2">
            <button type="button" className="min-h-14 min-w-0 flex-1 cursor-pointer rounded-md px-2 text-left hover:bg-bg" onClick={() => pick(id)}>
              <span className="block truncate font-medium">{title.trim() || NAMELESS}</span>
              <span className="text-xs text-muted">{new Date(updated_at).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}{id === current && " · đang mở"}</span>
            </button>
            {id !== current && <Button variant="ghost" aria-label={`Xóa ${title.trim() || NAMELESS}`} onClick={() => remove(id, title.trim() || NAMELESS)}>Xóa</Button>}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
