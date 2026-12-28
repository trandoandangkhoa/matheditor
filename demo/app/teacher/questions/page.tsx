"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Preview } from "@/app/teacher/questions/editor";
import { Sheet } from "@/app/teacher/assessments/[id]/print/sheet";
import { Alert, Button, buttonClass, Empty, Input, Load, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { downloadWord, loadKeys } from "@/lib/exam-data";
import { QUESTION_TYPE } from "@/lib/labels";
import { errorMessage } from "@/lib/messages";
import { lacking } from "@/lib/question-split";
import type { AnswerKey, Assessment, Page, Question } from "@/lib/types";
import { readWord, saveFound } from "@/lib/word-import";
import { clearAll } from "../../../backend";

/** The files a newcomer gets with one click, taken in the same way as a file of one's own. */
const FIRST = ["01-trac-nghiem-cach-trinh-bay.docx", "02-de-2025-ba-phan.docx", "03-mathtype.docx", "06-hinh-va-bang.docx"];
/** Marks of a place that could not be read: good for trying the import, not for a first look at an exam. */
const UNREAD = /\[(?:công thức|hình)/;

function toAssessment(questions: Question[], title: string, minutes: string): Assessment {
  return {
    id: "demo", title: title.trim() || "Đề kiểm tra", description: null, status: "DRAFT", subject_id: "math", grade_level_id: null, version_no: 1, row_version: 1,
    policy: { duration_minutes: Number(minutes) || null } as Assessment["policy"], item_count: questions.length,
    total_score: Math.round(questions.reduce((sum, q) => sum + q.default_score, 0) * 100) / 100,
    sections: [{ title: null, items: questions.map((q) => ({ id: q.id, question_id: q.id, question_version_no: q.version.version_no, question_type: q.question_type, score: q.default_score, content: q.version.content })) }],
  };
}

export default function Bank() {
  const cache = useQueryClient();
  const found = useQuery({ queryKey: ["questions"], staleTime: 0, queryFn: () => api<Page<Question>>("questions") });
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [exam, setExam] = useState({ title: "Đề kiểm tra", minutes: "45", answers: true });
  const [busy, setBusy] = useState("");
  const [failure, setFailure] = useState("");
  const [notes, setNotes] = useState<{ name: string; notes: string[] } | null>(null);
  const [sheet, setSheet] = useState<{ value: Assessment; keys?: Map<string, AnswerKey | null> } | null>(null);

  const run = async (name: string, work: () => Promise<void>) => {
    setBusy(name);
    setFailure("");
    setNotes(null);
    try {
      await work();
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setBusy("");
    }
  };
  const again = () => cache.invalidateQueries({ queryKey: ["questions"] });
  const samples = () => run("samples", async () => {
    const about = { subject_id: "math", grade_level_id: "grade-12", cognitive_level_code: null, default_score: 0.25, tags: ["mẫu"] };
    for (const name of FIRST) {
      const reply = await fetch(`${process.env.NEXT_PUBLIC_BASE}/mau/${name}`);
      if (!reply.ok) throw new Error(name);
      const { questions, pictures } = await readWord(new File([await reply.blob()], name));
      const sent = new Map<Blob, string>();
      for (const q of questions) if (!lacking(q).length && !UNREAD.test(JSON.stringify(q.stem))) await saveFound(q, about, pictures, sent, () => {});
    }
    await again();
  });

  if (sheet)
    return (
      <>
        <Button variant="secondary" className="mb-3 print:hidden" onClick={() => setSheet(null)}>← Về danh sách câu</Button>
        <Sheet {...sheet} />
      </>
    );

  return (
    <>
      <PageHeader title="Câu hỏi và xuất đề" actions={
        <>
          <Link className={buttonClass("secondary")} href="/teacher/questions/import">Nhập từ Word</Link>
          <Link className={buttonClass()} href="/teacher/questions/new">+ Soạn câu hỏi</Link>
        </>
      } />
      {failure && <div className="mb-3"><Alert>{failure}</Alert></div>}
      <Load query={found} isEmpty={(d) => !d.items.length} empty={<Empty action={<Button busy={busy === "samples"} onClick={samples}>Nạp câu hỏi mẫu</Button>}>Chưa có câu hỏi nào. Hãy soạn một câu, nhập từ Word, hoặc nạp vài câu mẫu.</Empty>}>
        {({ items }) => {
          const chosen = items.filter((q) => !left.has(q.id));
          const value = () => toAssessment(chosen, exam.title, exam.minutes);
          return (
            <>
              <section aria-label="Xuất đề" className="mb-4 flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
                <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
                  <Input label="Tên đề" value={exam.title} onChange={(e) => setExam({ ...exam, title: e.target.value })} />
                  <Input label="Số phút" inputMode="numeric" value={exam.minutes} onChange={(e) => setExam({ ...exam, minutes: e.target.value })} />
                </div>
                <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={exam.answers} onChange={(e) => setExam({ ...exam, answers: e.target.checked })} />Kèm đáp án và lời giải ở trang cuối</label>
                <div className="flex flex-wrap items-center gap-2">
                  <Button busy={busy === "word"} disabled={!chosen.length || !!busy} onClick={() => run("word", async () => setNotes(await downloadWord(value(), exam.answers)))}>Tải file Word</Button>
                  <Button variant="secondary" busy={busy === "print"} disabled={!chosen.length || !!busy} onClick={() => run("print", async () => { const v = value(); setSheet({ value: v, keys: exam.answers ? await loadKeys(v) : undefined }); })}>Bản in / PDF</Button>
                  <Button variant="ghost" onClick={() => setLeft(chosen.length ? new Set(items.map((q) => q.id)) : new Set())}>{chosen.length ? "Bỏ chọn hết" : "Chọn hết"}</Button>
                  <p role="status" className="text-sm text-muted">Đã chọn {chosen.length} trên {items.length} câu.</p>
                </div>
                {notes && <Alert tone="success">Đã tạo {notes.name}.</Alert>}
                {!!notes?.notes.length && <Alert tone="warning">Cần xem lại trong Word: {notes.notes.join("; ")}</Alert>}
              </section>
              <ol className="flex flex-col gap-3">
                {items.map((q, i) => (
                  <li key={q.id} aria-label={`Câu ${i + 1}`} className="rounded-xl border border-border bg-surface p-4 [contain-intrinsic-size:auto_14rem] [content-visibility:auto]">
                    <div className="mb-2 flex flex-wrap items-center gap-3">
                      <label className="flex min-h-11 items-center gap-2 font-semibold">
                        <input type="checkbox" className="size-5" checked={!left.has(q.id)} onChange={() => setLeft((all) => { const next = new Set(all); if (!next.delete(q.id)) next.add(q.id); return next; })} />Câu {i + 1}
                      </label>
                      <span className="text-sm text-muted">{QUESTION_TYPE[q.question_type]} · {q.default_score.toLocaleString("vi-VN")} điểm</span>
                      <Link className="ml-auto inline-flex min-h-11 items-center text-sm text-primary underline" href={`/teacher/questions/edit?id=${q.id}`} aria-label={`Sửa câu ${i + 1}`}>Sửa</Link>
                      <Button variant="ghost" aria-label={`Xóa câu ${i + 1}`} disabled={!!busy} onClick={() => confirm(`Xóa câu ${i + 1}?`) && run("delete", async () => { await api(`questions/${q.id}`, { method: "DELETE" }); await again(); })}>Xóa</Button>
                    </div>
                    <Preview content={q.version.content} />
                  </li>
                ))}
              </ol>
              <Button variant="danger" className="mt-6" disabled={!!busy} onClick={() => confirm("Xóa mọi câu hỏi, hình, công thức đã lưu và bản nháp của bản dùng thử trên trình duyệt này? Không lấy lại được.") && run("clear", async () => { await clearAll(); cache.clear(); location.reload(); })}>Xóa toàn bộ dữ liệu dùng thử</Button>
            </>
          );
        }}
      </Load>
    </>
  );
}
