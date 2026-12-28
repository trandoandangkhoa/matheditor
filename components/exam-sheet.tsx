"use client";

import { memo, useLayoutEffect, useRef } from "react";
import type { Block } from "@/lib/blocks";
import { answerText, columnsFor, letterOf, type Exam, type ExamItem } from "@/lib/exam";
import { Blocks } from "./blocks";

const COLUMNS = { 1: "grid-cols-1", 2: "grid-cols-2", 4: "grid-cols-4" };

function Lettered({ letter, blocks }: { letter: string; blocks: Block[] }) {
  return <div className="flex min-w-0 items-baseline gap-1.5"><b>{letter}</b><div className="min-w-0 flex-1"><Blocks blocks={blocks} /></div></div>;
}

function Question({ item }: { item: ExamItem }) {
  const { content, type } = item;
  return (
    <li className="exam-item">
      <p><b>Câu {item.number}.</b> ({item.score.toLocaleString("vi-VN")} điểm)</p>
      <Blocks blocks={content.blocks} />
      {!!content.options?.length && (
        <div className={`mt-1 grid gap-x-4 gap-y-1 ${COLUMNS[columnsFor(content.options)]}`}>
          {content.options.map((o) => <Lettered key={o.key} letter={letterOf(type, o.key)} blocks={o.blocks} />)}
        </div>
      )}
      {content.statements?.map((s) => <Lettered key={s.key} letter={letterOf(type, s.key)} blocks={s.blocks} />)}
      {(type === "FILL_IN" || type === "SHORT_ANSWER") && <p>Trả lời: ………………………………………</p>}
    </li>
  );
}

function Answer({ item }: { item: ExamItem }) {
  const parts: [string, Block[] | undefined][] = [["Hướng dẫn chấm:", item.key?.grading_guide_blocks], ["Bài giải mẫu:", item.key?.reference_solution_blocks], ["Lời giải:", item.key?.solution_blocks]];
  return (
    <li className="exam-item">
      <p><b>Câu {item.number}.</b> {answerText(item)}</p>
      {parts.map(([label, blocks]) => !!blocks?.length && <div key={label}><i>{label}</i><Blocks blocks={blocks} /></div>)}
    </li>
  );
}

/**
 * A test on A4 paper. The sheet is as wide on the screen as the text on paper, so what is measured here holds in print:
 * a formula wider than its line is drawn smaller, since paper cannot scroll.
 */
export const ExamSheet = memo(function ExamSheet({ exam, answers }: { exam: Exam; answers: boolean }) {
  const sheet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const formulas = [...sheet.current!.querySelectorAll<HTMLElement>(".katex")];
      for (const f of formulas) f.style.fontSize = "";
      // All read first, then all written: one layout, however many formulas.
      const tight = formulas.map((f) => {
        const box = f.closest<HTMLElement>(".formula-block, .formula-line") ?? sheet.current!; // a table cell has no line of its own
        const inner = f.querySelector<HTMLElement>(".katex-html") ?? f;
        const widest = Math.max(...[...inner.children].map((c) => c.getBoundingClientRect().width));
        return box.clientWidth / widest;
      });
      // 1.21em is KaTeX's own size.
      formulas.forEach((f, i) => { if (tight[i] < 1) f.style.fontSize = `${Math.max(0.4, 1.21 * tight[i] * 0.99)}em`; });
      for (const table of sheet.current!.querySelectorAll("table")) {
        table.style.zoom = "";
        const room = table.parentElement!.clientWidth / table.offsetWidth;
        if (room < 1) table.style.zoom = String(room * 0.99);
      }
    };
    fit();
    let live = true;
    void document.fonts.ready.then(() => live && fit());
    return () => { live = false; };
  }, [exam, answers]);

  const items = exam.sections.flatMap((s) => s.items);
  return (
    <div ref={sheet} className="exam-sheet">
      <h1 className="text-center text-xl font-bold">{exam.title}</h1>
      <p className="text-center">{items.length} câu · {exam.total.toLocaleString("vi-VN")} điểm{exam.minutes ? ` · Thời gian làm bài: ${exam.minutes} phút` : ""}</p>
      <p className="my-3">Họ và tên: ……………………………………………………… Lớp: ……………</p>
      {exam.description && <p className="mb-2 whitespace-pre-wrap italic">{exam.description}</p>}
      {exam.sections.map((s, i) => (
        <section key={i}>
          {s.title && <h2 className="mt-4 mb-1 break-after-avoid text-lg font-bold">{s.title}</h2>}
          <ol>{s.items.map((item) => <Question key={item.number} item={item} />)}</ol>
        </section>
      ))}
      {answers && (
        <section className="break-before-page">
          <h2 className="mt-4 mb-1 text-lg font-bold">Đáp án và lời giải</h2>
          <ol>{items.map((item) => <Answer key={item.number} item={item} />)}</ol>
        </section>
      )}
    </div>
  );
});
