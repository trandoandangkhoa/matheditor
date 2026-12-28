"use client";

import { useState } from "react";
import { Blocks } from "@/components/blocks";
import { Button, Modal } from "@/components/ui";
import type { Block } from "@/lib/blocks";

export type Shown = {
  type: string;
  stem: Block[];
  options: { content: Block[]; correct: boolean }[];
  statements: { content: Block[]; correct: boolean }[];
  accepted: string[];
  solution: Block[];
};

/** The question as a student meets it, while answering and after handing in (design XemHocSinh). */
export function StudentPreview({ question, close }: { question: Shown; close: () => void }) {
  const [phone, setPhone] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const choice = question.type === "SINGLE_CHOICE" || question.type === "MULTIPLE_CHOICE";
  const toggle = (label: string, on: boolean, run: () => void) => (
    <Button variant="secondary" aria-pressed={on} className="aria-pressed:border-portal aria-pressed:text-portal" onClick={run}>{label}</Button>
  );

  return (
    <Modal open wide title="Xem như học sinh" onClose={close}>
      <div className="mb-3 flex flex-wrap gap-4">
        <div role="group" aria-label="Thiết bị" className="flex gap-1">
          {toggle("Máy tính", !phone, () => setPhone(false))}
          {toggle("Điện thoại", phone, () => setPhone(true))}
        </div>
        <div role="group" aria-label="Thời điểm" className="flex gap-1">
          {toggle("Đang làm bài", !submitted, () => setSubmitted(false))}
          {toggle("Sau khi nộp", submitted, () => setSubmitted(true))}
        </div>
      </div>
      <div className={`mx-auto flex flex-col gap-3 rounded-lg border border-border p-4 ${phone ? "max-w-[390px]" : ""}`}>
        <Blocks blocks={question.stem} />
        {choice && question.options.map((o, i) => (
          <label key={i} className={`flex min-h-11 items-start gap-2 rounded-lg border p-2 ${submitted && o.correct ? "border-success" : "border-border"}`}>
            <input type={question.type === "SINGLE_CHOICE" ? "radio" : "checkbox"} name="preview" className="mt-1 size-5" disabled={submitted} />
            <b>{"ABCDEFGH"[i]}.</b>
            <div className="min-w-0 flex-1"><Blocks blocks={o.content} /></div>
            {submitted && o.correct && <span className="text-sm text-success">✓ Đáp án đúng</span>}
          </label>
        ))}
        {question.type === "TRUE_FALSE" && question.statements.map((o, i) => (
          <div key={i} className="flex flex-wrap items-start gap-2">
            <b>{"abcdefgh"[i]})</b>
            <div className="min-w-0 flex-1"><Blocks blocks={o.content} /></div>
            {submitted
              ? <span className="text-sm text-success">{o.correct ? "Đúng" : "Sai"}</span>
              : ["Đúng", "Sai"].map((v) => <label key={v} className="flex min-h-11 items-center gap-1"><input type="radio" name={`preview-${i}`} className="size-5" />{v}</label>)}
          </div>
        ))}
        {(question.type === "FILL_IN" || question.type === "SHORT_ANSWER") && (
          submitted
            ? <p className="text-success">Đáp án chấp nhận: {question.accepted.join("; ")}</p>
            : <input aria-label="Câu trả lời" className="min-h-11 rounded-lg border border-border bg-surface px-3" />
        )}
        {question.type === "ESSAY" && !submitted && <textarea aria-label="Bài làm" rows={5} className="rounded-lg border border-border bg-surface p-3" />}
        {submitted && question.solution.length > 0 && (
          <section className="border-t border-border pt-3">
            <h3 className="mb-1 font-semibold">Lời giải</h3>
            <Blocks blocks={question.solution} />
          </section>
        )}
      </div>
      <Button variant="secondary" className="mt-3" onClick={close}>Quay lại soạn</Button>
    </Modal>
  );
}
