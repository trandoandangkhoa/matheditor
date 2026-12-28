"use client";

import { useEffect, useMemo, useState } from "react";
import { ExamSheet } from "@/components/exam-sheet";
import { Alert, Button } from "@/components/ui";
import { fileName, toExam, type Exam } from "@/lib/exam";
import type { AnswerKey, Assessment } from "@/lib/types";

// Kept with the sheet: any other page of the app prints as the browser sees fit.
const PAPER = '@page { size: A4; margin: 2cm; @bottom-center { content: "Trang " counter(page) "/" counter(pages); font: 10pt sans-serif; } }';

/** The test on paper, with its print button. */
export function Sheet({ value, keys }: { value: Assessment; keys?: Map<string, AnswerKey | null> }) {
  const exam: Exam = useMemo(() => toExam(value, keys), [value, keys]);
  const [preparing, setPreparing] = useState(false);
  // The browser proposes the title as the name of the PDF.
  useEffect(() => {
    const before = document.title;
    document.title = `${fileName(value.title)}${keys ? " - dap an" : ""}`;
    return () => { document.title = before; };
  }, [value.title, keys]);

  const print = async () => {
    setPreparing(true);
    // A picture still on its way would leave a hole on paper. One that never comes does not hold up the rest.
    const pictures = [...document.querySelectorAll<HTMLImageElement>(".exam-sheet img")].map((image) => image.decode().catch(() => {}));
    await Promise.race([Promise.all([document.fonts.ready, ...pictures]), new Promise((resolve) => setTimeout(resolve, 10_000))]);
    setPreparing(false);
    window.print();
  };
  const hidden = exam.sections.flatMap((s) => s.items).filter((i) => i.key === null).map((i) => i.number);
  return (
    <>
      <style>{PAPER}</style>
      <div className="mb-4 flex flex-col gap-2 print:hidden">
        <Button className="self-start" busy={preparing} onClick={print}>In hoặc lưu PDF</Button>
        <p className="text-sm text-muted">Để có file PDF, chọn “Lưu dưới dạng PDF” ở ô máy in. Bỏ chọn “Đầu trang và chân trang” nếu không muốn trình duyệt in thêm ngày và địa chỉ.</p>
        {hidden.length > 0 && <Alert tone="warning">Bạn không có quyền xem đáp án của câu {hidden.join(", ")}.</Alert>}
      </div>
      <div className="overflow-x-auto print:overflow-visible"><ExamSheet exam={exam} answers={!!keys} /></div>
    </>
  );
}
