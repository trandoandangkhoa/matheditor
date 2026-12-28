"use client";

import type { Editor as Tiptap } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Blocks } from "@/components/blocks";
import { stepPast, useFormulaPanel } from "@/components/formula-panel";
import { NodePicker, type PickedNode } from "@/components/node-picker";
import { PictureDialog, type PictureAttrs } from "@/components/picture-dialog";
import { Ribbon, type DrawTool, type Tab } from "@/components/ribbon";
import type { DrawingDialogProps } from "@/components/solid-dialog";
import { blockPos, RichField, type FieldHandlers, type PictureTarget } from "@/components/rich-field";
import { Alert, Button, Card, Input, Select } from "@/components/ui";
import { acceptedAnswers } from "@/lib/answers";
import { api, ApiError } from "@/lib/api";
import { isBlank, withoutUrls, type Block } from "@/lib/blocks";
import { QUESTION_TYPE } from "@/lib/labels";
import { errorMessage, fieldMessage } from "@/lib/messages";
import { useGradeLevels } from "@/lib/queries";
import { canonical, isSupported } from "@/lib/question-doc";
import { endWithParagraph, pictureUrls } from "@/lib/question-schema";
import { uploadDrawing } from "@/lib/upload-picture";
import { useDraftCopy } from "@/lib/use-draft-copy";
import { useUnsavedWarning } from "@/lib/use-unsaved";
import type { AnswerKey, Level, Question, QuestionContent, Subject } from "@/lib/types";
import { StudentPreview } from "./student-preview";

// The drawing tools are loaded only when one is opened.
const DIALOGS = {
  plane: dynamic(() => import("@/components/plane-dialog").then((m) => m.PlaneDialog), { ssr: false }),
  solid: dynamic(() => import("@/components/solid-dialog").then((m) => m.SolidDialog), { ssr: false }),
  variation: dynamic(() => import("@/components/variation-dialog").then((m) => m.VariationDialog), { ssr: false }),
};
type Drawing = keyof typeof DIALOGS;
/** The dialog a picture was drawn with, if this editor has it. */
const drawnWith = (node?: Node) => {
  const kind = node?.attrs.drawing?.kind;
  return typeof kind === "string" && Object.hasOwn(DIALOGS, kind) ? (kind as Drawing) : undefined;
};

/** `id` only tells the fields apart on screen: each keeps its own editor when items are removed or moved. */
type Item = { id: number; content: Block[]; correct: boolean };
type Accepted = { value: string; match: string; tolerance: string };
type Draft = {
  nodes: PickedNode[];
  type: string; subject: string; grade: string; level: string; difficulty: string; score: string; visibility: string; tags: string;
  stem: Block[]; options: Item[]; statements: Item[]; accepted: Accepted[]; guide: Block[]; solution: Block[];
};
type Problem = { text: string; target: string };

const clock = (at: number) => new Date(at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

let lastItem = 0;
const item = (content: Block[] = [], correct = false): Item => ({ id: ++lastItem, content, correct });

const fields = (d: Draft) => [d.stem, ...d.options.map((o) => o.content), ...d.statements.map((o) => o.content), d.guide, d.solution];

const isChoice = (type: string) => type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE";
const LETTERS = "ABCDEFGH";
/** Pictures the student sees while answering. */
const hasFigure = (d: Draft) => {
  const shown = isChoice(d.type) ? d.options : d.type === "TRUE_FALSE" ? d.statements : [];
  return [d.stem, ...shown.map((o) => o.content)].some((blocks) => blocks.some((b) => b.type === "image"));
};
/** A field holding only spaces counts as empty. */
const filled = (blocks: Block[]) => (isBlank(blocks) ? [] : blocks);
/** Every field in the same words, so that only a real change counts as one. */
const settled = (d: Draft): Draft => ({
  ...d,
  stem: canonical(d.stem), guide: canonical(d.guide), solution: canonical(d.solution),
  options: d.options.map((o) => ({ ...o, content: canonical(o.content) })),
  statements: d.statements.map((o) => ({ ...o, content: canonical(o.content) })),
});

/** The stored question as form values, or null when it holds content this editor cannot keep. */
function toDraft(question: Question | null, key: AnswerKey | null): Draft | null {
  const content: QuestionContent | undefined = question?.version.content;
  const items = (list: QuestionContent["options"], correct: (k: string) => boolean): Item[] => list?.map((o) => item(o.blocks, correct(o.key))) ?? [];
  const options = items(content?.options, (k) => !!key?.correct_option_keys?.includes(k));
  const statements = items(content?.statements, (k) => !!key?.statement_truth?.[k]);
  const draft: Draft = {
    nodes: question?.nodes?.map((n) => ({ curriculum_id: n.curriculum_id, node_id: n.id, name: n.name ?? "(mục đã xóa)" })) ?? [],
    type: question?.question_type ?? "SINGLE_CHOICE",
    subject: question?.subject_id ?? "",
    grade: question?.grade_level?.id ?? "",
    level: question?.cognitive_level?.code ?? "",
    difficulty: question?.difficulty?.toString() ?? "",
    score: question?.default_score.toString() ?? "1",
    visibility: question?.visibility ?? "PRIVATE",
    tags: question?.tags.join(", ") ?? "",
    stem: content?.blocks ?? [],
    options: options.length ? options : Array.from({ length: 4 }, () => item()),
    statements: statements.length ? statements : Array.from({ length: 4 }, () => item([], true)),
    accepted: key?.accepted_answers?.map((a) => ({ value: a.value, match: a.match, tolerance: a.tolerance?.toString() ?? "" }))
      ?? [{ value: "", match: "NORMALIZED_TEXT", tolerance: "" }],
    guide: key?.grading_guide_blocks ?? [],
    solution: key?.solution_blocks ?? [],
  };
  return fields(draft).every(isSupported) ? draft : null;
}

/** A copy kept in the browser, as form values, or null when this version of the page cannot read it. */
function fromCopy(d: Draft): Draft | null {
  try {
    // Item numbers start again with each page: an old one could meet a new one.
    const items = (list: Item[]) => list.map((o) => item(o.content, o.correct));
    const draft = { ...d, options: items(d.options), statements: items(d.statements) };
    return fields(draft).every(isSupported) ? draft : null;
  } catch {
    return null;
  }
}

function toPayload(draft: Draft, previous: Question | null, stored: AnswerKey | null) {
  // What the editor does not show (input_spec, answer_modes, score policy and table, grading notes,
  // reference solution) is carried over; only the fields this form owns are replaced.
  const old = previous?.version.content;
  const content: QuestionContent = { ...(old ?? {}), schema_version: 1, blocks: filled(draft.stem) };
  const answer: AnswerKey = { ...(stored ?? {}) };
  delete answer.solution_blocks;
  delete answer.grading_guide_blocks;
  if (isChoice(draft.type)) {
    content.options = draft.options.map((o, i) => ({ key: LETTERS[i], blocks: filled(o.content) }));
    answer.correct_option_keys = draft.options.flatMap((o, i) => (o.correct ? [LETTERS[i]] : []));
  } else if (draft.type === "TRUE_FALSE") {
    const keys = draft.statements.map((_, i) => LETTERS[i].toLowerCase());
    content.statements = draft.statements.map((o, i) => ({ key: keys[i], blocks: filled(o.content) }));
    answer.statement_truth = Object.fromEntries(draft.statements.map((o, i) => [keys[i], o.correct]));
    // The table is keyed by number of correct statements; the API refuses counts above the statements left.
    if (answer.score_table)
      answer.score_table = Object.fromEntries(Object.entries(answer.score_table as Record<string, number>).filter(([n]) => Number(n) <= keys.length));
  } else if (draft.type === "FILL_IN" || draft.type === "SHORT_ANSWER") {
    answer.accepted_answers = acceptedAnswers(draft.accepted);
  } else if (filled(draft.guide).length) {
    answer.grading_guide_blocks = draft.guide;
  }
  if (filled(draft.solution).length) answer.solution_blocks = draft.solution;
  // Carried-over parts and pictures hold the signed URLs they were read with.
  return withoutUrls({ content, answer_key: answer });
}

/** What still has to be filled in, in the order it appears on the page. */
function missing(d: Draft, subject: string): Problem[] {
  const found: Problem[] = [];
  const need = (bad: boolean, text: string, target: string) => bad && found.push({ text, target });
  const picture = (blocks: Block[], name: string, target: string) =>
    need(blocks.some((b) => b.type === "image" && !b.alt?.trim()), `${name}: Hình chưa có mô tả.`, target);
  need(isBlank(d.stem), "Đề bài: Không được để trống.", "field-stem");
  picture(d.stem, "Đề bài", "field-stem");
  const list = isChoice(d.type) ? d.options : d.type === "TRUE_FALSE" ? d.statements : [];
  list.forEach((o, i) => {
    const name = isChoice(d.type) ? `Phương án ${LETTERS[i]}` : `Ý ${LETTERS[i].toLowerCase()}`;
    need(isBlank(o.content), `${name}: Không được để trống.`, `field-${o.id}`);
    picture(o.content, name, `field-${o.id}`);
  });
  need(isChoice(d.type) && !d.options.some((o) => o.correct), "Chưa chọn đáp án đúng.", "correct");
  need((d.type === "FILL_IN" || d.type === "SHORT_ANSWER") && !acceptedAnswers(d.accepted).length, "Chưa nhập đáp án chấp nhận.", "accepted");
  if (d.type === "ESSAY") picture(d.guide, "Hướng dẫn chấm", "field-guide");
  picture(d.solution, "Lời giải", "field-solution");
  need(!subject, "Môn: Không được để trống.", "meta-subject");
  need(!d.grade, "Khối: Không được để trống.", "meta-grade");
  need(!(Number(d.score) > 0 && Number(d.score) <= 100), "Điểm: Giá trị ngoài khoảng cho phép.", "meta-score");
  return found;
}

const FIELD: [RegExp, (d: Draft, n: number) => [name: string, target: string]][] = [
  [/^content\.blocks/, () => ["Đề bài", "field-stem"]],
  [/^content\.options\[(\d+)\]/, (d, n) => [`Phương án ${LETTERS[n]}`, `field-${d.options[n]?.id}`]],
  [/^content\.statements\[(\d+)\]/, (d, n) => [`Ý ${LETTERS[n]?.toLowerCase()}`, `field-${d.statements[n]?.id}`]],
  [/^answer_key\.correct_option_keys/, () => ["Đáp án đúng", "correct"]],
  [/^answer_key\.accepted_answers\[(\d+)\]/, (_, n) => [`Đáp án chấp nhận ${n + 1}`, "accepted"]],
  [/^answer_key\.accepted_answers/, () => ["Đáp án chấp nhận", "accepted"]],
  [/^answer_key\.solution_blocks/, () => ["Lời giải", "field-solution"]],
  [/^answer_key\.grading_guide_blocks/, () => ["Hướng dẫn chấm", "field-guide"]],
  [/^grade_level_id/, () => ["Khối", "meta-grade"]],
  [/^subject_id/, () => ["Môn", "meta-subject"]],
  [/^default_score/, () => ["Điểm", "meta-score"]],
  [/^tags/, () => ["Nhãn", "meta-tags"]],
];
function refused(error: unknown, d: Draft): Problem[] {
  if (!(error instanceof ApiError) || error.errors.length === 0) return [{ text: errorMessage(error), target: "" }];
  return error.errors.map((e) => {
    const rule = FIELD.find(([pattern]) => pattern.test(e.field));
    const [name, target] = rule ? rule[1](d, Number(e.field.match(rule[0])?.[1])) : [e.field, ""];
    // The API refuses a picture uploaded by someone else in a question of one's own.
    const message = e.code === "UNKNOWN_REFERENCE" && e.field.endsWith(".file_id")
      ? "Không dùng được hình này vì do giáo viên khác tải lên hoặc đã bị xóa. Hãy bỏ hình rồi chèn ảnh của bạn."
      : fieldMessage(e.code);
    return { text: `${name}: ${message}`, target };
  });
}

function jump(target: string) {
  const element = document.getElementById(target);
  if (!element) return;
  const control = element.matches("input,select,[contenteditable]") ? element : element.querySelector<HTMLElement>("input,select,[contenteditable]");
  control?.focus({ preventScroll: true });
  element.scrollIntoView({ block: "center" });
}

/** Runs once the browser has a network again, while it is on screen. */
function WhenOnline({ run }: { run: () => void }) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    const online = () => latest.current();
    addEventListener("online", online);
    return () => removeEventListener("online", online);
  }, []);
  return null;
}

export function Editor({ question, answerKey, saved, onDirty }: {
  question: Question | null; answerKey: AnswerKey | null; saved: (id: string, message: string) => void; onDirty?: (dirty: boolean) => void;
}) {
  const [initial] = useState(() => toDraft(question, answerKey));
  const [draft, setDraft] = useState(initial);
  const [failures, setFailures] = useState<Problem[]>([]);
  const [blocked, setBlocked] = useState<{ why: "offline" | "conflict"; asNew: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const grades = useGradeLevels();
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => api<Subject[]>("subjects") });
  const levels = useQuery({ queryKey: ["cognitive-levels"], queryFn: () => api<Level[]>("subjects/cognitive-levels") });
  const [before] = useState(() => initial && JSON.stringify(settled(initial)));
  const dirty = !!draft && JSON.stringify(settled(draft)) !== before;
  // Moves with every successful call: a save that fails halfway must not leave the next one stale.
  const rowVersion = useRef(question?.row_version);

  const copies = useDraftCopy({ target: question?.id ?? "new", value: draft, dirty, rowVersion });
  /** Counts restored copies: the fields read their text only when they are made. */
  const [round, setRound] = useState(0);

  const [stemEditor, setStemEditor] = useState<Tiptap | null>(null);
  const [focused, setFocused] = useState<Tiptap | null>(null);
  const active = focused ?? stemEditor;
  const [tab, setTab] = useState<Tab>("home");
  const [reordering, setReordering] = useState(false);
  const [preview, setPreview] = useState(false);
  const formula = useFormulaPanel();
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  // `drawing` says which tool is open instead of the picture dialog.
  const [picture, setPicture] = useState<(PictureTarget & { editor: Tiptap; drawing?: Drawing; graph?: boolean }) | null>(null);

  // An open formula is work too: publishing now would leave it out.
  const unsaved = dirty || !!picture || formula.isOpen;
  useEffect(() => onDirty?.(unsaved), [unsaved, onDirty]);
  useUnsavedWarning(unsaved);

  if (!draft)
    return (
      <div className="flex flex-col gap-3">
        <Alert tone="info">Câu hỏi có nội dung mà trình soạn này chưa sửa được, nên chỉ xem để tránh mất nội dung.</Alert>
        {question && <Card title="Nội dung"><Preview content={question.version.content} /></Card>}
      </div>
    );

  const change = (next: (d: Draft) => Draft) => {
    // Messages from the last save attempt no longer describe what is on screen; a conflict stays.
    setFailures([]);
    setDraft((d) => next(d!));
  };
  const set = (next: Partial<Draft>) => change((d) => ({ ...d, ...next }));
  const setItem = (key: "options" | "statements", id: number, next: Partial<Item>) =>
    change((d) => ({ ...d, [key]: d[key].map((o) => (o.id === id ? { ...o, ...next } : o)) }));
  const subject = draft.subject || (subjects.data?.length === 1 ? subjects.data[0].id : "");
  const list = isChoice(draft.type) ? "options" : draft.type === "TRUE_FALSE" ? "statements" : null;

  const openPicture = (editor: Tiptap, where: PictureTarget) => setPicture({ editor, ...where, drawing: drawnWith(where.node) });
  const handlers: FieldHandlers = {
    ready: (id, editor) => void (id === "field-stem" && setStemEditor(editor)),
    focus: setFocused,
    gone: (editor) => {
      setFocused((f) => (f === editor ? null : f));
      formula.gone(editor);
    },
    formula: formula.open,
    picture: openPicture,
    pasted: setPasteNote,
  };

  const insertPicture = (attrs: PictureAttrs) => {
    const { editor, pos, node } = picture!;
    // Another file is no longer the figure that was drawn.
    if (node) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs, ...(attrs.file_id === node.attrs.file_id ? {} : { drawing: null }) }));
    else editor.chain().insertContentAt(pos, { type: "picture", attrs }).command(endWithParagraph).run();
    setPicture(null);
  };

  const removePicture = () => {
    const { editor, pos, node } = picture!;
    editor.view.dispatch(editor.state.tr.delete(pos, pos + node!.nodeSize));
    setPicture(null);
  };
  /** The ribbon's picture button: edits the selected picture (a touch screen has no double click), else inserts one. */
  const pictureTool = () => {
    if (!active) return;
    const { selection } = active.state;
    // Not openPicture: here a drawn figure too can be swapped for a photo, or removed.
    if (selection instanceof NodeSelection && selection.node.type.name === "picture") setPicture({ editor: active, pos: selection.from, node: selection.node });
    else openPicture(active, { pos: blockPos(active) });
  };

  /** The ribbon's drawing buttons: edits the selected figure of that kind (a touch screen has no double click). */
  const drawingTool = (tool: DrawTool) => {
    if (!active) return;
    const { selection } = active.state;
    const drawing = tool === "graph" ? "plane" : tool;
    if (selection instanceof NodeSelection && drawnWith(selection.node) === drawing) return setPicture({ editor: active, pos: selection.from, node: selection.node, drawing, graph: tool === "graph" });
    setPicture({ editor: active, pos: blockPos(active), drawing, graph: tool === "graph" });
  };
  /** Throws when the upload fails, so that the dialog stays open with its work. */
  const insertDrawing: DrawingDialogProps["insert"] = async ({ png, drawing, alt, caption, width_hint }) => {
    const { editor, pos, node } = picture!;
    const { file_id, url } = await uploadDrawing(png);
    pictureUrls.set(file_id, url);
    const attrs = { file_id, url, alt, caption: caption ?? null, width_hint, drawing };
    if (node) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs, url_expires_at: null }));
    else editor.chain().insertContentAt(pos, { type: "picture", attrs }).command(endWithParagraph).run();
    stepPast(editor);
  };
  const DrawingDialog = picture?.drawing && DIALOGS[picture.drawing];

  const submit = async (asNew: boolean) => {
    setBlocked(null);
    const lacking = missing(draft, subject);
    setFailures(lacking);
    if (lacking.length) return;
    setBusy(true);
    const meta = {
      grade_level_id: draft.grade,
      cognitive_level_code: draft.level || null,
      difficulty: draft.difficulty ? Number(draft.difficulty) : null,
      default_score: Number(draft.score),
      tags: draft.tags.split(",").map((t) => t.trim()).filter(Boolean),
      curriculum_tags: draft.nodes.map(({ curriculum_id, node_id }) => ({ curriculum_id, node_id })),
      // "Has a figure" follows the pictures; it is left alone on a question that never had one here.
      ...(hasFigure(draft) || (initial && hasFigure(initial)) ? { has_figure: hasFigure(draft) } : {}),
    };
    try {
      const payload = toPayload(draft, question, answerKey);
      if (!question || asNew) {
        const created = await api<{ id: string }>("questions", {
          method: "POST",
          body: { question_type: draft.type, subject_id: subject, visibility: asNew ? "PRIVATE" : draft.visibility, ...meta, ...payload },
        });
        copies.finish();
        saved(created.id, "Đã lưu nháp");
      } else {
        const updated = await api<Question>(`questions/${question.id}`, { method: "PATCH", version: rowVersion.current, body: meta });
        rowVersion.current = updated.row_version;
        // A new version sends the question back to draft, so only make one when the text or answer changed.
        if (JSON.stringify(toPayload(settled(draft), question, answerKey)) !== JSON.stringify(toPayload(settled(initial!), question, answerKey))) {
          const version = await api<{ row_version: number }>(`questions/${question.id}/versions`, { method: "POST", version: rowVersion.current, body: payload });
          rowVersion.current = version.row_version;
        }
        copies.finish();
        saved(question.id, "Đã lưu");
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === "NETWORK") setBlocked({ why: "offline", asNew });
      else if (error instanceof ApiError && (error.status === 412 || error.code === "CONCURRENCY_CONFLICT")) setBlocked({ why: "conflict", asNew });
      else setFailures(refused(error, draft));
    } finally {
      setBusy(false);
    }
  };

  const takeOver = ({ key, saved: copy }: (typeof copies.left)[number]) => {
    const found = copy.value && fromCopy(copy.value);
    if (!found) {
      copies.drop(key);
      return setFailures([{ text: "Không đọc được bản nháp này.", target: "" }]);
    }
    if (dirty && !confirm("Thay phần đang soạn bằng bản nháp này?")) return;
    // Saving must notice a version newer than the one the copy started from.
    if (copy.rowVersion !== undefined) rowVersion.current = copy.rowVersion;
    setFailures([]);
    setBlocked(null);
    setDraft(found);
    setRound((n) => n + 1);
    copies.drop(key);
  };

  const note = (targetId: string) =>
    failures.filter((f) => f.target === targetId).map((f, i) => <p key={i} className="text-sm text-danger">⚠ {f.text}</p>);
  const field = (id: string, label: string, blocks: Block[], onChange: (blocks: Block[]) => void) => (
    <div className="min-w-0">
      <RichField id={id} label={label} blocks={blocks} onChange={onChange} handlers={handlers} />
      {note(id)}
    </div>
  );
  const heading = "text-base font-semibold";

  const addItem = () => list && draft[list].length < 8 && set({ [list]: [...draft[list], item()] });
  const itemList = (key: "options" | "statements") => {
    const items = draft[key];
    const swap = (i: number, j: number) => {
      const next = [...items];
      [next[i], next[j]] = [next[j], next[i]];
      set({ [key]: next });
    };
    return (
      <section id={key === "options" ? "correct" : undefined} aria-label={key === "options" ? "Phương án" : "Các mệnh đề"} className="flex flex-col gap-3">
        {key === "options" && note("correct")}
        <ul className="flex flex-col gap-3">
          {items.map((o, i) => {
            const letter = key === "options" ? LETTERS[i] : LETTERS[i].toLowerCase();
            const name = key === "options" ? `Phương án ${letter}` : `Ý ${letter}`;
            return (
              <li key={o.id} className="flex items-start gap-2">
                <label className="flex min-h-11 min-w-11 shrink-0 items-center gap-1">
                  <input type={key === "options" && draft.type === "SINGLE_CHOICE" ? "radio" : "checkbox"} name={key === "options" ? "correct" : undefined}
                    className="size-5" checked={o.correct} aria-label={key === "options" ? `${name} là đáp án đúng` : `${name} là mệnh đề đúng`}
                    onChange={(e) => (key === "options" && draft.type === "SINGLE_CHOICE"
                      ? set({ options: items.map((p) => ({ ...p, correct: p.id === o.id })) })
                      : setItem(key, o.id, { correct: e.target.checked }))} />
                  <b>{letter}{key === "options" ? "." : ")"}</b>
                  {key === "statements" && <span className="w-9 text-xs text-muted">{o.correct ? "Đúng" : "Sai"}</span>}
                </label>
                <div className="min-w-0 flex-1">{field(`field-${o.id}`, name, o.content, (content) => setItem(key, o.id, { content }))}</div>
                {reordering && (
                  <>
                    <Button variant="ghost" aria-label={`Đưa ${name} lên`} disabled={i === 0} className="min-w-11" onClick={() => swap(i, i - 1)}>↑</Button>
                    <Button variant="ghost" aria-label={`Đưa ${name} xuống`} disabled={i === items.length - 1} className="min-w-11" onClick={() => swap(i, i + 1)}>↓</Button>
                  </>
                )}
                <Button variant="ghost" aria-label={`Bỏ ${name}`} disabled={items.length <= (key === "options" ? 2 : 1)} className="min-w-11"
                  onClick={() => set({ [key]: items.filter((p) => p.id !== o.id) })}>✕</Button>
              </li>
            );
          })}
        </ul>
        <Button variant="secondary" className="self-start" disabled={items.length >= 8} onClick={addItem}>{key === "options" ? "+ Thêm phương án" : "+ Thêm ý"}</Button>
      </section>
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 max-sm:pb-36"
      // A file dropped beside a field would make the browser leave the page and the draft with it.
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
      {grades.data?.length === 0 && <Alert tone="info">Máy chủ chưa có danh mục khối và môn nên chưa lưu được câu hỏi.</Alert>}

      <div className="sticky top-0 z-10 rounded-xl border border-border bg-surface px-3 py-2">
        {/* A phone has no room for this row and the formula panel together. */}
        <div className={`flex flex-wrap items-center gap-2 ${formula.isOpen ? "max-sm:hidden" : ""}`}>
          <Link className={`inline-flex min-h-11 items-center px-1 text-sm text-primary underline ${question ? "max-sm:hidden" : ""}`} href="/teacher/questions">Về ngân hàng</Link>
          <p role="status" className="flex-1 text-sm text-muted max-sm:order-last max-sm:basis-full">{formula.isOpen ? "Bấm Xong ở công thức rồi mới lưu được" : dirty ? `Bản nháp, có thay đổi chưa lưu${copies.kept === "failed" ? ". ⚠ Máy này không giữ tạm được, hãy bấm Lưu sớm" : copies.kept ? `. Đã giữ tạm trên máy này lúc ${clock(copies.kept)}` : ""}` : question ? "Chưa có thay đổi" : "Bản nháp"}</p>
          <Button variant="secondary" className="max-sm:ml-auto" onClick={() => setPreview(true)}>Xem như học sinh</Button>
          <Button busy={busy} disabled={!!picture || formula.isOpen || (!!question && !dirty)} onClick={() => submit(false)}>Lưu</Button>
        </div>
        {/* On a phone the tools sit under the thumb, above the app's own tab bar. */}
        <div className={formula.isOpen ? "max-sm:hidden" : "max-sm:fixed max-sm:inset-x-0 max-sm:bottom-14 max-sm:z-20 max-sm:border-t max-sm:border-border max-sm:bg-surface max-sm:px-2"}>
          <Ribbon editor={active} tab={tab} setTab={setTab} actions={{
            formula: () => active && formula.open(active, active.state.selection.to),
            picture: pictureTool,
            draw: drawingTool,
            addOption: list && draft[list].length < 8 ? addItem : undefined,
            reorder: list ? () => setReordering(!reordering) : undefined,
            reordering,
            solution: () => jump("field-solution"),
            guide: draft.type === "ESSAY" ? () => jump("field-guide") : undefined,
          }} />
        </div>
        {formula.view}
        {/* In the bar that stays in sight: the field pasted into may be far down the page. */}
        {pasteNote && (
          <Alert>
            <span className="inline-flex flex-col items-start gap-1 align-top">
              <b>Kiểm tra lại phần vừa dán</b>
              {pasteNote}
              <Button variant="secondary" onClick={() => setPasteNote(null)}>Đã hiểu</Button>
            </span>
          </Alert>
        )}
      </div>

      {copies.left.map((left) => (
        <Alert key={left.key} tone="info">
          <span className="inline-flex flex-col items-start gap-1 align-top">
            <b>Có bản nháp chưa lưu từ {clock(left.saved.at)} ngày {new Date(left.saved.at).toLocaleDateString("vi-VN")}</b>
            {question && left.saved.rowVersion !== question.row_version && "Câu hỏi đã được sửa sau bản nháp này. Khôi phục để xem lại; khi lưu, hệ thống sẽ hỏi trước chứ không ghi đè."}
            <span className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => takeOver(left)}>Khôi phục</Button>
              <Button variant="ghost" onClick={() => confirm("Xóa hẳn bản nháp này?") && copies.drop(left.key)}>Bỏ bản nháp</Button>
            </span>
          </span>
        </Alert>
      ))}
      {failures.length > 0 && (
        <Alert>
          <span className="inline-flex flex-col items-start gap-1 align-top">
            <b>Chưa lưu được{failures.some((f) => f.target) && `, còn ${failures.length} chỗ cần sửa`}</b>
            {failures.map((f, i) => <span key={i}>{f.text}</span>)}
            {failures.some((f) => f.target) && <Button variant="secondary" onClick={() => jump(failures.find((f) => f.target)!.target)}>Tới chỗ đầu tiên</Button>}
          </span>
        </Alert>
      )}
      {blocked?.why === "offline" && (
        <Alert>
          <span className="inline-flex flex-col items-start gap-1 align-top">
            <b>Mất kết nối, câu hỏi chưa được lưu</b>
            Bài soạn còn nguyên trên trang này{typeof copies.kept === "number" && " và được giữ tạm trên máy này"}. {question && !blocked.asNew ? "Có mạng lại, hệ thống sẽ tự lưu." : "Có mạng lại thì bấm Lưu."}
            <Button variant="secondary" busy={busy} onClick={() => submit(blocked.asNew)}>Thử lưu lại</Button>
            {/* Only an edit: its row version stops a double save. The first try of a new question may have arrived. */}
            {question && !blocked.asNew && !formula.isOpen && !picture && <WhenOnline run={() => !busy && submit(false)} />}
          </span>
        </Alert>
      )}
      {blocked?.why === "conflict" && question && (
        <Alert>
          <span className="inline-flex flex-col items-start gap-1 align-top">
            <b>Câu hỏi này vừa được sửa ở nơi khác</b>
            Lưu lúc này sẽ ghi đè bản kia nên hệ thống đã dừng lại. Hãy xem bản mới trước khi quyết định.
            <span className="flex flex-wrap gap-2">
              <Link className="inline-flex min-h-11 items-center text-primary underline" href={`/teacher/questions/${question.id}`} target="_blank" rel="noopener">Xem bản mới</Link>
              <Button variant="secondary" busy={busy} onClick={() => submit(true)}>Lưu bài của tôi thành câu mới</Button>
            </span>
          </span>
        </Alert>
      )}

      <div key={round} className="flex flex-wrap items-start gap-4">
        <article aria-label="Nội dung câu hỏi" className="flex min-w-0 max-w-[50rem] flex-[999_1_32rem] flex-col gap-5 rounded-lg border border-border bg-surface p-4 text-[17px] sm:p-10">
          <section className="flex flex-col gap-1">
            <h2 className={heading}>Đề bài</h2>
            {field("field-stem", "Đề bài", draft.stem, (stem) => set({ stem }))}
          </section>
          {list && itemList(list)}
          {(draft.type === "FILL_IN" || draft.type === "SHORT_ANSWER") && (
            <section id="accepted" className="flex flex-col gap-2">
              <h2 className={heading}>Đáp số chấp nhận</h2>
              {note("accepted")}
              {draft.accepted.map((a, i) => {
                const update = (next: Partial<Accepted>) => set({ accepted: draft.accepted.map((o, j) => (j === i ? { ...o, ...next } : o)) });
                return (
                  <div key={i} className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
                    <Input label={`Đáp án ${i + 1}`} value={a.value} onChange={(e) => update({ value: e.target.value })} />
                    <Select label="So khớp" value={a.match} onChange={(e) => update({ match: e.target.value })}>
                      <option value="NORMALIZED_TEXT">Văn bản</option>
                      <option value="NUMERIC">Số (dùng dấu chấm)</option>
                    </Select>
                    <Input label="Sai số" inputMode="decimal" disabled={a.match !== "NUMERIC"} value={a.tolerance} onChange={(e) => update({ tolerance: e.target.value })} />
                    <Button variant="ghost" disabled={draft.accepted.length === 1} onClick={() => set({ accepted: draft.accepted.filter((_, j) => j !== i) })}>Bỏ</Button>
                  </div>
                );
              })}
              <Button variant="secondary" className="self-start" disabled={draft.accepted.length >= 20}
                onClick={() => set({ accepted: [...draft.accepted, { value: "", match: "NORMALIZED_TEXT", tolerance: "" }] })}>+ Thêm đáp án</Button>
            </section>
          )}
          {draft.type === "ESSAY" && (
            <section className="flex flex-col gap-1">
              <h2 className={heading}>Hướng dẫn chấm <span className="text-sm font-normal text-muted">(học sinh không thấy)</span></h2>
              {field("field-guide", "Hướng dẫn chấm", draft.guide, (guide) => set({ guide }))}
            </section>
          )}
          <section className="flex flex-col gap-1 border-t border-border pt-4">
            <h2 className={heading}>Lời giải <span className="text-sm font-normal text-muted">(không bắt buộc, học sinh thấy sau khi nộp bài)</span></h2>
            {field("field-solution", "Lời giải", draft.solution, (solution) => set({ solution }))}
          </section>
        </article>

        <aside aria-label="Thông tin câu hỏi" className="flex min-w-0 flex-[1_1_17rem] flex-col gap-3 rounded-lg border border-border bg-surface p-4">
          <h2 className={heading}>Thông tin câu hỏi</h2>
          <Select label="Loại câu hỏi" value={draft.type} disabled={!!question} onChange={(e) => {
            // Switching to single choice keeps at most the first correct option.
            const first = draft.options.findIndex((o) => o.correct);
            const options = e.target.value === "SINGLE_CHOICE" ? draft.options.map((o, i) => ({ ...o, correct: i === first })) : draft.options;
            set({ type: e.target.value, options });
          }}>
            {Object.entries(QUESTION_TYPE).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </Select>
          <div id="meta-subject">
            <Select label="Môn" value={subject} disabled={!!question} onChange={(e) => set({ subject: e.target.value })}>
              <option value="">Chọn môn</option>
              {subjects.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <div id="meta-grade">
            <Select label="Khối" value={draft.grade} onChange={(e) => set({ grade: e.target.value })}>
              <option value="">Chọn khối</option>
              {grades.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </Select>
          </div>
          <Select label="Mức độ nhận thức" value={draft.level} onChange={(e) => set({ level: e.target.value })}>
            <option value="">Chưa chọn</option>
            {levels.data?.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </Select>
          <Select label="Độ khó" value={draft.difficulty} onChange={(e) => set({ difficulty: e.target.value })}>
            <option value="">Chưa chọn</option>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
          <div id="meta-score">
            <Input label="Điểm mặc định" type="number" min="0.01" max="100" step="0.01" value={draft.score} onChange={(e) => set({ score: e.target.value })} />
          </div>
          <NodePicker subjectId={subject} gradeId={draft.grade} current={draft.nodes[0]?.curriculum_id} onPick={(node) => {
            if (!draft.nodes.some((n) => n.node_id === node.node_id)) set({ nodes: [...draft.nodes, node] });
          }} />
          {draft.nodes.length > 0 && (
            <ul aria-label="Chủ đề đã gắn" className="flex flex-wrap gap-2">
              {draft.nodes.map((n) => (
                <li key={n.node_id} className="flex items-center gap-1 rounded-full border border-border pl-3 text-sm">
                  {n.name}
                  <button type="button" aria-label={`Bỏ chủ đề ${n.name}`} className="min-h-11 min-w-11 cursor-pointer" onClick={() => set({ nodes: draft.nodes.filter((o) => o.node_id !== n.node_id) })}>✕</button>
                </li>
              ))}
            </ul>
          )}
          {!question && (
            <Select label="Ai được dùng" value={draft.visibility} onChange={(e) => set({ visibility: e.target.value })}>
              <option value="PRIVATE">Chỉ mình tôi</option>
              <option value="ORGANIZATION">Cả tổ chức</option>
            </Select>
          )}
          <div id="meta-tags">
            <Input label="Nhãn (cách nhau bằng dấu phẩy)" value={draft.tags} onChange={(e) => set({ tags: e.target.value })} />
          </div>
        </aside>
      </div>

      {picture && !picture.drawing && <PictureDialog initial={picture.node?.attrs} file={picture.file} done={insertPicture} remove={removePicture} close={() => setPicture(null)} />}
      {DrawingDialog && (
        <DrawingDialog graph={picture.graph} insert={insertDrawing} close={() => setPicture(null)}
          initial={picture.node && { drawing: picture.node.attrs.drawing, alt: picture.node.attrs.alt, caption: picture.node.attrs.caption ?? undefined, width_hint: picture.node.attrs.width_hint ?? undefined }} />
      )}
      {preview && (
        <StudentPreview close={() => setPreview(false)} question={{
          type: draft.type, stem: draft.stem, options: draft.options, statements: draft.statements,
          accepted: acceptedAnswers(draft.accepted).map((a) => a.value), solution: filled(draft.solution),
        }} />
      )}
    </div>
  );
}

/** Read-only rendering, for people who may see the question but not change it. */
export function Preview({ content }: { content: QuestionContent }) {
  return (
    <div className="flex flex-col gap-3">
      <Blocks blocks={content.blocks} />
      {content.options?.map((o) => <div key={o.key} className="flex gap-2"><b>{o.key}.</b><div className="min-w-0"><Blocks blocks={o.blocks} /></div></div>)}
      {content.statements?.map((o) => <div key={o.key} className="flex gap-2"><b>{o.key})</b><div className="min-w-0"><Blocks blocks={o.blocks} /></div></div>)}
    </div>
  );
}
