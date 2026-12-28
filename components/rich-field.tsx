"use client";

import type { Editor } from "@tiptap/core";
import { Fragment, Slice, type Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type NodeViewProps } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import type { Block } from "@/lib/blocks";
import { emptyReport, officeHtml, pasteNotice } from "@/lib/office-math";
import { formulasInHtml, textToDoc } from "@/lib/paste-math";
import { fromDoc, tidyTable, toDoc, type DocNode } from "@/lib/question-doc";
import { Picture, pictureUrls, questionExtensions } from "@/lib/question-schema";
import { BlockImage } from "./blocks";

export const isMath = (node?: Node | null) => node?.type.name === "mathInline" || node?.type.name === "mathBlock";

/** Whether the cursor is where only running text can go. */
export const inContainer = (editor: Editor, pos = editor.state.selection.to) => {
  const at = editor.state.doc.resolve(pos);
  return at.depth > 0 && ["table", "bulletList", "orderedList"].includes(at.node(1).type.name);
};
/** Where a block (picture, formula on its own line) goes: a list item or table cell cannot hold one. */
export const blockPos = (editor: Editor, pos = editor.state.selection.to) => (inContainer(editor, pos) ? editor.state.doc.resolve(pos).after(1) : pos);

export type PictureTarget = { pos: number; file?: File; node?: Node };
export type FieldHandlers = {
  ready: (id: string, editor: Editor) => void;
  focus: (editor: Editor) => void;
  gone: (editor: Editor) => void;
  formula: (editor: Editor, pos: number, node?: Node) => void;
  picture: (editor: Editor, target: PictureTarget) => void;
  /** What could not be pasted as it was; null after a paste where all went well. */
  pasted: (notice: string | null) => void;
};

function PictureView({ node, selected }: NodeViewProps) {
  const { file_id, url, alt, caption, width_hint } = node.attrs;
  return (
    <NodeViewWrapper as="figure" className={selected ? "rich-picture ProseMirror-selectednode" : "rich-picture"}>
      <BlockImage id={file_id} url={url ?? undefined} alt={alt || "Hình chưa có mô tả"} width={width_hint ?? undefined} />
      {caption && <figcaption className="text-sm text-muted">{caption}</figcaption>}
      {!alt?.trim() && <p className="text-sm text-danger">⚠ Thêm mô tả hình (bấm đúp vào hình)</p>}
    </NodeViewWrapper>
  );
}

const imageFile = (data: DataTransfer | null) => Array.from(data?.files ?? []).find((f) => f.type.startsWith("image/"));
const tidy = (node: DocNode): DocNode => (node.type === "table" ? tidyTable(node) : node.content ? { ...node, content: node.content.map(tidy) } : node);

/** One field of the question: its own Tiptap instance, so undo stays in the field. */
export function RichField({ id, label, blocks, onChange, handlers }: {
  id: string; label: string; blocks: Block[]; onChange: (blocks: Block[]) => void; handlers: FieldHandlers;
}) {
  const [extensions] = useState(() =>
    questionExtensions().map((e) => (e.name === "picture" ? Picture.extend({ addNodeView: () => ReactNodeViewRenderer(PictureView) }) : e)));
  const [content] = useState(() => {
    for (const block of blocks) if (block.type === "image") pictureUrls.set(block.file_id, block.url);
    return toDoc(blocks);
  });
  const self = useRef<Editor | null>(null);

  const edit = (node: Node, pos: number) => {
    if (isMath(node)) handlers.formula(self.current!, pos, node);
    else handlers.picture(self.current!, { pos, node });
  };

  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content,
    // Markdown shortcuts would turn "2*3*4" into italics and "1. " into a list.
    enableInputRules: false,
    enablePasteRules: false,
    onUpdate: ({ editor }) => onChange(fromDoc(editor.getJSON())),
    onFocus: ({ editor }) => handlers.focus(editor),
    editorProps: {
      attributes: { id, class: "rich-content", role: "textbox", "aria-label": label, "aria-multiline": "true" },
      handleClickOn: (_view, _pos, node, nodePos, event, direct) => {
        if (direct && isMath(node) && !event.shiftKey) edit(node, nodePos);
        return false; // ProseMirror still selects the node.
      },
      handleDoubleClickOn: (_view, _pos, node, nodePos, _event, direct) => {
        if (!direct || node.type.name !== "picture") return false;
        edit(node, nodePos);
        return true;
      },
      handleKeyDown: (view, event) => {
        const { selection } = view.state;
        // Alt+= opens a formula, as in Word.
        if (event.altKey && !event.ctrlKey && event.code === "Equal") {
          if (selection instanceof NodeSelection && isMath(selection.node)) edit(selection.node, selection.from);
          else handlers.formula(self.current!, selection.to);
          return true;
        }
        if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.metaKey) return false;
        if (selection instanceof NodeSelection && (isMath(selection.node) || selection.node.type.name === "picture")) {
          edit(selection.node, selection.from);
          return true;
        }
        // A cell holds one paragraph: Enter is a new line in it.
        const parent = selection.$from.depth > 1 ? selection.$from.node(-1).type.name : "";
        return (parent === "tableCell" || parent === "tableHeader") && !!self.current?.commands.setHardBreak();
      },
      handlePaste: (view, event) => {
        // Word and Excel put a picture of the text beside the text: take a file only when there is no text.
        const file = imageFile(event.clipboardData);
        if (!file || event.clipboardData!.getData("text/plain").trim()) return false;
        handlers.picture(self.current!, { pos: blockPos(self.current!, view.state.selection.to), file });
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const file = imageFile(event.dataTransfer);
        // Dragging a picture already in a field can offer its image as a file too: that is a move, not an upload.
        if (!file || moved || event.dataTransfer!.getData("text/html").includes("data-picture")) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.selection.to;
        handlers.picture(self.current!, { pos: blockPos(self.current!, at), file });
        return true;
      },
      // LaTeX between dollar signs, copied as plain text, becomes formulas.
      clipboardTextParser: (text, _context, _plain, view) => {
        const nodes = textToDoc(text, inContainer(self.current!));
        return (nodes ? Slice.maxOpen(Fragment.fromJSON(view.state.schema, nodes)) : null) as Slice; // Null: ProseMirror's own reading.
      },
      // A list in a table cell would be moved out of the table: its items become paragraphs of the cell.
      transformPastedHTML: (html) => {
        const report = emptyReport();
        // Before the parser: Word keeps its formulas in comments, which it would drop.
        const page = new DOMParser().parseFromString(officeHtml(html, report), "text/html");
        for (const li of page.querySelectorAll("td li, th li")) {
          const line = page.createElement("p");
          line.append(...li.childNodes);
          li.replaceWith(line);
        }
        for (const list of page.querySelectorAll("td ul, td ol, th ul, th ol")) list.replaceWith(...list.childNodes);
        formulasInHtml(page, report);
        handlers.pasted(pasteNotice(report));
        return page.body.innerHTML;
      },
      transformPasted: (slice, view) => {
        const json = slice.content.toJSON() as DocNode[] | null;
        if (!json) return slice;
        return new Slice(Fragment.fromJSON(view.state.schema, json.map(tidy)), slice.openStart, slice.openEnd);
      },
    },
  });

  useEffect(() => {
    if (!editor) return;
    self.current = editor;
    handlers.ready(id, editor);
    return () => handlers.gone(editor);
    // Handlers only call state setters; a new object each render must not re-register the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, id]);

  return <EditorContent editor={editor} className="min-w-0" />;
}
