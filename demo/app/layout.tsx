import type { Metadata } from "next";
import "./demo.css";
import { Frame } from "../frame";

export const metadata: Metadata = {
  title: "Bộ công cụ soạn Toán (dùng thử)",
  description: "Soạn công thức, vẽ hình, nhập đề Word có MathType, xuất Word và PDF. Chạy hoàn toàn trong trình duyệt.",
  referrer: "no-referrer",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body><Frame>{children}</Frame></body>
    </html>
  );
}
