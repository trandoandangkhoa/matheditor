"use client";

import Link from "next/link";
import { buttonClass, Empty } from "@/components/ui";

export default function NotFound() {
  return <main className="p-4"><Empty action={<Link className={buttonClass()} href="/">Mở trình soạn thảo</Link>}>Không có trang này.</Empty></main>;
}