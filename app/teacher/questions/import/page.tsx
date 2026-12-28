"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Blocks } from "@/components/blocks";
import { Alert, Button, buttonClass, Card, Input, PageHeader, Select } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { Block } from "@/lib/blocks";
import { UnreadableFile } from "@/lib/docx-read";
import { QUESTION_TYPE } from "@/lib/labels";
import { errorMessage } from "@/lib/messages";
import { useGradeLevels } from "@/lib/queries";
import { asType, lacking, possibleTypes, type Found } from "@/lib/question-split";
import type { Level, Subject } from "@/lib/types";
import { useUnsavedWarning } from "@/lib/use-unsaved";
import { readWord, saveFound, Unsure, withUrls, type Imported } from "@/lib/word-import";

type Row = { id: number; found: Found; chosen: boolean; saved?: string; error?: string };

export default function ImportWord() {
  const [file, setFile] = useState<Imported | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState("");
  const [progress, setProgress] = useState<{ done: number; all: number; wait: number } | null>(null);
  const [result, setResult] = useState("");
  const [about, setAbout] = useState({ subject: "", grade: "", level: "", score: "0,25", tags: "" });
  const stop = useRef(false);
  const sent = useRef(new Map<Blob, string>());
  const grades = useGradeLevels();
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => api<Subject[]>("subjects") });
  const levels = useQuery({ queryKey: ["cognitive-levels"], queryFn: () => api<Level[]>("subjects/cognitive-levels") });
  const subject = about.subject || (subjects.data?.length === 1 ? subjects.data[0].id : "");
  const score = Number(about.score.replace(",", "."));

  // Pictures of the file, to look at before anything is uploaded.
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    const made = new Map([...(file?.pictures ?? [])].map(([id, blob]) => [id, URL.createObjectURL(blob)]));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URLs live as long as the file is shown
    setUrls(made);
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, [file]);

  const waiting = rows.filter((r) => !r.saved);
  useUnsavedWarning(!!progress || waiting.length > 0);

  const read = async (chosen: File) => {
    if (waiting.length && !confirm("Bỏ các câu chưa lưu để đọc tệp khác?")) return;
    setReading(true);
    setProblem("");
    setResult("");
    try {
      const found = await readWord(chosen);
      setFile(found);
      sent.current = new Map();
      setRows(found.questions.map((q, id) => ({ id, found: q, chosen: true })));
      if (!found.questions.length) setProblem('Không tìm thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng "Câu 1.", "Câu 2."… ở đầu dòng.');
    } catch (error) {
      if (!(error instanceof UnreadableFile)) console.error(error);
      setProblem(error instanceof UnreadableFile ? error.message : "Không đọc được tệp này. Hãy mở tệp bằng Word, lưu lại thành .docx rồi thử lại.");
    } finally {
      setReading(false);
    }
  };

  const change = useCallback((id: number, next: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...next } : r))), []);

  const ready = waiting.filter((r) => r.chosen && !lacking(r.found).length);
  const unready = waiting.filter((r) => r.chosen).length - ready.length;
  const missing = [!subject && "môn", !about.grade && "khối", !(score > 0 && score <= 100) && "điểm mỗi câu"].filter(Boolean).join(", ");

  const save = async () => {
    stop.current = false;
    setResult("");
    let done = 0;
    const meta = { subject_id: subject, grade_level_id: about.grade, cognitive_level_code: about.level || null, default_score: score, tags: about.tags.split(",").map((t) => t.trim()).filter(Boolean) };
    for (const [i, row] of ready.entries()) {
      if (stop.current) break;
      const show = (wait: number) => setProgress({ done: i, all: ready.length, wait });
      show(0);
      change(row.id, { error: undefined });
      try {
        change(row.id, { saved: await saveFound(row.found, meta, file!.pictures, sent.current, show) });
        done++;
      } catch (error) {
        // Not chosen any more: a second try could make a second copy.
        if (error instanceof Unsure) change(row.id, { chosen: false, error: "Mất kết nối khi đang lưu câu này nên không rõ đã lưu hay chưa. Hãy xem trong ngân hàng trước khi chọn lưu lại." });
        else change(row.id, { error: errorMessage(error) });
        // Every other question would fail for the same reason.
        if (error instanceof Unsure || (error instanceof ApiError && (error.status === 0 || error.status === 401 || error.status === 403 || error.status === 429 || error.status >= 500))) break;
      }
    }
    setProgress(null);
    setResult(`Đã lưu ${done} trên ${ready.length} câu vào ngân hàng câu hỏi, ở trạng thái nháp.`);
  };

  return (
    <>
      <PageHeader title="Nhập câu hỏi từ Word" actions={<Link className={buttonClass("secondary")} href="/teacher/questions">Về ngân hàng câu hỏi</Link>} />
      <div className="flex flex-col gap-4">
        <Card>
          <label className="flex flex-col gap-1 font-medium">
            Tệp Word (.docx)
            <input
              type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={reading || !!progress}
              className="min-h-11 rounded-lg border border-border bg-surface p-2 font-normal"
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                // The same file can be chosen again after it was corrected.
                e.target.value = "";
                if (chosen) void read(chosen);
              }}
            />
          </label>
          <p className="mt-2 text-sm text-muted">
            Tệp được đọc ngay trên máy này. Công thức của Word và MathType thành công thức sửa được. Đáp án được lấy từ bảng đáp án, dòng &quot;Chọn A&quot;, hoặc phương án gạch chân hay tô màu.
          </p>
          {reading && <p role="status" className="mt-2">Đang đọc tệp…</p>}
        </Card>
        {problem && <Alert>{problem}</Alert>}
        {!!file?.notes.length && (
          <Alert tone="info">
            <b>Những chỗ cần xem lại trong tệp</b>
            <ul className="list-disc pl-6">{file.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </Alert>
        )}

        {rows.length > 0 && (
          <>
            <Card title="Thông tin chung">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Select label="Môn" value={subject} onChange={(e) => setAbout({ ...about, subject: e.target.value })}>
                  <option value="">Chọn môn</option>
                  {subjects.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
                <Select label="Khối" value={about.grade} onChange={(e) => setAbout({ ...about, grade: e.target.value })}>
                  <option value="">Chọn khối</option>
                  {grades.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </Select>
                <Select label="Mức độ" value={about.level} onChange={(e) => setAbout({ ...about, level: e.target.value })}>
                  <option value="">Chưa đặt</option>
                  {levels.data?.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
                </Select>
                <Input label="Điểm mỗi câu" inputMode="decimal" value={about.score} hint="Dùng khi tệp không ghi điểm" onChange={(e) => setAbout({ ...about, score: e.target.value })} />
                <Input label="Nhãn" value={about.tags} hint="Cách nhau bằng dấu phẩy" onChange={(e) => setAbout({ ...about, tags: e.target.value })} />
              </div>
            </Card>

            <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3">
              <Button onClick={save} disabled={!ready.length || !!missing || !!progress} busy={!!progress}>{`Lưu ${ready.length} câu`}</Button>
              {progress && <Button variant="secondary" onClick={() => (stop.current = true)}>Dừng</Button>}
              <p role="status" className="min-w-0 flex-1 text-sm">
                {progress
                  ? progress.wait ? `Máy chủ giới hạn số hình tải lên. Đang chờ ${progress.wait} giây rồi lưu tiếp.` : `Đang lưu câu ${progress.done + 1} trên ${progress.all}…`
                  : [result, missing && `Còn thiếu: ${missing}.`, unready > 0 && `${unready} câu cần bổ sung nên chưa lưu được.`, `Tệp có ${rows.length} câu.`].filter(Boolean).join(" ")}
              </p>
            </div>

            <ol className="flex flex-col gap-3">
              {rows.map((row) => <Item key={row.id} row={row} urls={urls} busy={!!progress} change={change} />)}
            </ol>
          </>
        )}
      </div>
    </>
  );
}

const Item = memo(function Item({ row, urls, busy, change }: { row: Row; urls: Map<string, string>; busy: boolean; change: (id: number, next: Partial<Row>) => void }) {
  const { id, found, chosen, saved, error } = row;
  const show = (blocks: Block[]) => <Blocks blocks={withUrls(blocks, urls)} />;
  const needs = useMemo(() => lacking(found), [found]);
  const set = (next: Partial<Found>) => change(id, { found: { ...found, ...next } });
  const name = `Câu ${found.number}`;
  const locked = busy || !!saved;
  const single = found.type === "SINGLE_CHOICE";
  const types = possibleTypes(found);

  return (
    // A long file has hundreds of formulas: what is off screen is not laid out.
    <li className="rounded-xl border border-border bg-surface p-4 [contain-intrinsic-size:auto_20rem] [content-visibility:auto]" aria-label={name}>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 items-center gap-2 font-semibold">
          <input type="checkbox" className="size-5" checked={chosen && !saved} disabled={locked} onChange={(e) => change(id, { chosen: e.target.checked })} />
          {name}
        </label>
        <select aria-label={`Loại của ${name.toLowerCase()}`} className="min-h-11 rounded-lg border border-border bg-surface px-2 text-sm" value={found.type} disabled={locked || types.length < 2} onChange={(e) => change(id, { found: asType(found, e.target.value) })}>
          {types.map((t) => <option key={t} value={t}>{QUESTION_TYPE[t]}</option>)}
        </select>
        {found.score !== undefined && <span className="text-sm text-muted">{found.score.toLocaleString("vi-VN")} điểm</span>}
        {found.level && <span className="text-sm text-muted">Nhãn: {found.level}</span>}
        {saved && <Link className="text-sm text-success underline" target="_blank" href={`/teacher/questions/${saved}`}>✓ Đã lưu, mở để sửa</Link>}
      </div>
      {error && <Alert>{error}</Alert>}
      {found.doubts.map((d) => <p key={d} className="text-sm text-warning">⚠ {d}</p>)}
      {!saved && needs.map((n) => <p key={n} className="text-sm text-danger">⚠ {n}</p>)}

      <div className="mt-2 flex flex-col gap-2">
        {show(found.stem)}
        {(single || found.type === "MULTIPLE_CHOICE") && (
          <fieldset disabled={locked} className="flex flex-col gap-1">
            <legend className="sr-only">Đáp án đúng của {name.toLowerCase()}</legend>
            {found.options.map((o, i) => (
              <label key={i} className={`flex min-h-11 items-start gap-2 rounded-lg border p-2 ${o.correct ? "border-success" : "border-border"}`}>
                <input
                  type={single ? "radio" : "checkbox"} name={`right-${id}`} className="mt-1 size-5" checked={o.correct} aria-label={`Phương án ${"ABCDEFGH"[i]} là đáp án đúng`}
                  onChange={(e) => set({ options: found.options.map((x, j) => ({ ...x, correct: j === i ? e.target.checked : single ? false : x.correct })) })}
                />
                <b>{"ABCDEFGH"[i]}.</b>
                <div className="min-w-0 flex-1">{show(o.blocks)}</div>
              </label>
            ))}
          </fieldset>
        )}
        {found.type === "TRUE_FALSE" && found.statements.map((s, i) => (
          <fieldset key={i} disabled={locked} className="flex flex-wrap items-start gap-2">
            <legend className="sr-only">Ý {"abcdefgh"[i]}</legend>
            <b>{"abcdefgh"[i]})</b>
            <div className="min-w-0 flex-1">{show(s.blocks)}</div>
            {[true, false].map((v) => (
              <label key={String(v)} className="flex min-h-11 items-center gap-1">
                <input type="radio" name={`truth-${id}-${i}`} className="size-5" checked={s.truth === v} onChange={() => set({ statements: found.statements.map((x, j) => (j === i ? { ...x, truth: v } : x)) })} />
                {v ? "Đúng" : "Sai"}
              </label>
            ))}
          </fieldset>
        ))}
        {found.type === "SHORT_ANSWER" && (
          <Input label="Đáp án chấp nhận" hint="Nhiều đáp án cách nhau bằng dấu chấm phẩy" value={found.accepted.join(";")} disabled={locked} onChange={(e) => set({ accepted: e.target.value.split(";") })} />
        )}
        {([["Hướng dẫn chấm", found.type === "ESSAY" ? found.guide : []], ["Bài giải mẫu", found.type === "ESSAY" ? found.reference : []], ["Lời giải", found.solution]] as const).map(([title, blocks]) => blocks.length > 0 && (
          <details key={title}>
            <summary className="min-h-11 cursor-pointer py-2 font-medium">{title}</summary>
            {show(blocks)}
          </details>
        ))}
      </div>
    </li>
  );
});
