import type { Metadata } from "next";
import "./demo.css";
import { Frame } from "../frame";

export const metadata: Metadata = {
  title: "Soạn thảo Toán (dùng thử)",
  description: "Soạn văn bản có công thức, đồ thị, hình vẽ và bảng biến thiên; mở và lưu tệp Word có MathType. Chạy hoàn toàn trong trình duyệt.",
  referrer: "no-referrer",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body><Frame>{children}</Frame></body>
    </html>
  );
}
