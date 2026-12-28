"use client";

import type { Editor } from "@tiptap/core";
import { GapCursor } from "@tiptap/pm/gapcursor";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection, Selection, type Transaction } from "@tiptap/pm/state";
import { useEffect, useRef, useState } from "react";
import { endWithParagraph } from "@/lib/doc-schema";
import { MathInput } from "./math-input";
import { blockPos, inContainer, isMath } from "./rich-field";

type Panel = { key: number; editor: Editor; block: boolean; initial?: string; seed?: string; canBlock: boolean };

/** A formula or figure left selected would be replaced by the next keystroke or insert: put the cursor after it. */
export function stepPast(editor: Editor) {
  const { selection, doc, tr } = editor.state;
  if (selection instanceof NodeSelection) {
    const after = doc.resolve(selection.to);
    editor.view.dispatch(tr.setSelection(Selection.findFrom(after, 1, true) ?? new GapCursor(after)));
  }
}

/**
 * The one formula editor of the site, for any page with a RichField.
 * Give `open` to the field as its `formula` handler, call `gone` when the field goes, and put `view` in the toolbar.
 * `seed` is a template a new formula begins with, its boxes still to be filled.
 */
export function useFormulaPanel() {
  const [panel, setPanel] = useState<Panel | null>(null);
  // Where the panel's formula goes; kept up to date while the document changes under it.
  const target = useRef(0);
  const opened = useRef(0);

  useEffect(() => {
    if (!panel) return;
    const follow = ({ transaction, appendedTransactions }: { transaction: Transaction; appendedTransactions: Transaction[] }) => {
      for (const t of [transaction, ...appendedTransactions]) target.current = t.mapping.map(target.current);
    };
    panel.editor.on("transaction", follow);
    return () => void panel.editor.off("transaction", follow);
  }, [panel]);

  const open = (editor: Editor, pos: number, node?: Node, seed?: string) => {
    target.current = pos;
    setPanel({
      key: ++opened.current, editor, seed, initial: node?.attrs.latex, block: node?.type.name === "mathBlock",
      canBlock: node?.type.name === "mathBlock" || !inContainer(editor, pos),
    });
  };

  const insert = (latex: string, block: boolean) => {
    if (!panel) return;
    const { editor, initial: was } = panel;
    const pos = target.current;
    const type = block ? "mathBlock" : "mathInline";
    const formula = { type, attrs: { latex } };
    if (was === undefined) return void editor.chain().insertContentAt(block ? blockPos(editor, pos) : pos, formula).command(endWithParagraph).run();
    // Only if that same formula is still there.
    const node = editor.state.doc.nodeAt(pos);
    if (!isMath(node) || node!.attrs.latex !== was) return;
    if (node!.type.name === type) editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "latex", latex));
    else editor.chain().insertContentAt({ from: pos, to: pos + node!.nodeSize }, formula).command(endWithParagraph).run();
  };

  const close = () => {
    const editor = panel!.editor;
    setPanel(null);
    stepPast(editor);
    editor.view.focus(); // Now, not in the next frame as commands.focus() does: keys typed at once would be lost.
  };

  return {
    isOpen: !!panel,
    open,
    gone: (editor: Editor) => setPanel((p) => (p?.editor === editor ? null : p)),
    view: panel && <MathInput key={panel.key} initial={panel.initial} seed={panel.seed} block={panel.block} canBlock={panel.canBlock} insert={insert} close={close} />,
  };
}
