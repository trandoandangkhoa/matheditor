"use client";

import type { Editor } from "@tiptap/core";
import { Fragment, Slice, type Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type NodeViewProps } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { emptyReport, officeHtml, pasteNotice } from "@/lib/office-math";
import { formulasInHtml, textToDoc } from "@/lib/paste-math";
import { nodesOf, tidyTable, type DocNode } from "@/lib/doc-nodes";
import { documentExtensions, endWithParagraph, Picture, pictureUrls } from "@/lib/doc-schema";
import { BlockImage } from "./blocks";
import { Pages, type PageOptions } from "./pages";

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
  ready: (editor: Editor) => void;
  gone: (editor: Editor) => void;
  formula: (editor: Editor, pos: number, node?: Node) => void;
  picture: (editor: Editor, target: PictureTarget) => void;
  /** What could not be pasted as it was; null after a paste where all went well. */
  pasted: (notice: string | null) => void;
};

function PictureView({ node, selected }: NodeViewProps) {
  const { file_id, url, alt, caption, width_hint, textAlign } = node.attrs;
  return (
    <NodeViewWrapper as="figure" data-align={textAlign ?? "center"} className={selected ? "rich-picture ProseMirror-selectednode" : "rich-picture"}>
      <BlockImage id={file_id} url={url ?? undefined} alt={alt || "Hình"} width={width_hint ?? undefined} />
      {caption && <figcaption className="text-center italic">{caption}</figcaption>}
    </NodeViewWrapper>
  );
}

const imageFile = (data: DataTransfer | null) => Array.from(data?.files ?? []).find((f) => f.type.startsWith("image/"));
const tidy = (node: DocNode): DocNode => (node.type === "table" ? tidyTable(node) : node.content ? { ...node, content: node.content.map(tidy) } : node);

/** The text of a document on its page. `content` is read once: another document needs another field. */
export function RichField({ label, content, onChange, handlers, paper, counted }: {
  label: string; content: DocNode; onChange: () => void; handlers: FieldHandlers; paper: PageOptions["paper"]; counted: PageOptions["counted"];
}) {
  const [extensions] = useState(() =>
    [...documentExtensions().map((e) => (e.name === "picture" ? Picture.extend({ addNodeView: () => ReactNodeViewRenderer(PictureView) }) : e)), Pages.configure({ paper, counted })]);
  const [start] = useState(() => {
    for (const { attrs } of nodesOf(content, "picture")) pictureUrls.set(String(attrs!.file_id), attrs!.url as string | undefined);
    return content;
  });
  const self = useRef<Editor | null>(null);

  const edit = (node: Node, pos: number) => {
    if (isMath(node)) handlers.formula(self.current!, pos, node);
    else handlers.picture(self.current!, { pos, node });
  };

  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content: start,
    // Markdown shortcuts would turn "2*3*4" into italics and "1. " into a list.
    enableInputRules: false,
    enablePasteRules: false,
    onUpdate: onChange,
    editorProps: {
      attributes: { class: "rich-content", role: "textbox", "aria-label": label, "aria-multiline": "true" },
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
        if (event.key !== "Enter" || event.shiftKey) return false;
        // Ctrl+Enter starts a new page, as in Word.
        if (event.ctrlKey || event.metaKey) return !inContainer(self.current!) && self.current!.chain().insertContent({ type: "pageBreak" }).command(endWithParagraph).run();
        if (selection instanceof NodeSelection && (isMath(selection.node) || selection.node.type.name === "picture")) {
          edit(selection.node, selection.from);
          return true;
        }
        return false;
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
    handlers.ready(editor);
    return () => handlers.gone(editor);
    // Handlers only call state setters; a new object each render must not re-register the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  return <EditorContent editor={editor} className="min-w-0" />;
}
