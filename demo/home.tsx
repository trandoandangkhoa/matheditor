"use client";

import Link from "next/link";
import { buttonClass, Card, PageHeader } from "@/components/ui";

const TOOLS = [
  { title: "Soạn câu hỏi", href: "/teacher/questions/new", go: "Mở trình soạn", text: "Gõ công thức bằng nút bấm hoặc LaTeX, hai cách luôn khớp nhau. Vẽ hình phẳng, đồ thị, hình không gian, bảng biến thiên. Dán công thức từ Word." },
  { title: "Nhập từ Word", href: "/teacher/questions/import", go: "Chọn tệp Word", text: "Đọc đề .docx, tách từng câu, nhận đáp án và lời giải. Công thức Word và MathType thành công thức sửa được." },
  { title: "Xuất đề", href: "/teacher/questions", go: "Chọn câu để xuất", text: "Chọn câu đã soạn, tải về Word với công thức sửa được, hoặc in ra PDF." },
];

export function Home({ samples }: { samples: { file: string; title: string; about: string }[] }) {
  return (
    <>
      <PageHeader title="Dùng thử bộ công cụ soạn Toán" />
      <div className="grid gap-4 md:grid-cols-3">
        {TOOLS.map((t) => (
          <Card key={t.href} title={t.title}>
            <p className="mb-3 text-muted">{t.text}</p>
            <Link className={buttonClass()} href={t.href}>{t.go}</Link>
          </Card>
        ))}
      </div>
      <Card title="Tệp Word mẫu để thử nhập" className="mt-4">
        <p className="mb-3 text-muted">Tải một tệp về rồi chọn nó ở trang Nhập từ Word. Bạn cũng có thể dùng đề của mình: tệp được đọc ngay trên máy.</p>
        <ul className="divide-y divide-border">
          {samples.map((s) => (
            <li key={s.file} className="py-2">
              <a className="inline-flex min-h-11 items-center font-medium text-primary underline" href={`${process.env.NEXT_PUBLIC_BASE}/mau/${s.file}`} download>{s.title}</a>
              <p className="text-sm text-muted">{s.about}</p>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Cần biết trước khi dùng" className="mt-4">
        <ul className="list-disc pl-6">
          <li>Xóa dữ liệu trình duyệt là mất câu hỏi. Muốn giữ, hãy xuất ra Word.</li>
          <li>Chưa đọc được tệp .doc đời cũ, hình WMF/EMF và hình vẽ bằng công cụ của Word. Phần mềm sẽ báo rõ chỗ thiếu.</li>
          <li>Hãy so lại câu hỏi với đề gốc sau khi nhập, nhất là công thức có dấu cảnh báo.</li>
        </ul>
      </Card>
    </>
  );
}
