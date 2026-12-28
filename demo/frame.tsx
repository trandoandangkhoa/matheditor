"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Providers } from "@/components/providers";
import { install } from "./backend";

// Before the first call of any page.
if (typeof window !== "undefined") install();

const NAV = [["/", "Giới thiệu"], ["/teacher/questions/new/", "Soạn câu hỏi"], ["/teacher/questions/import/", "Nhập từ Word"], ["/teacher/questions/", "Câu hỏi và xuất đề"]];

export function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <Providers>
      <div data-portal="teacher" className="min-h-dvh max-sm:pb-20 print:pb-0">
        <header className="border-b-2 border-portal bg-surface print:hidden">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2">
            <span className="py-2 text-lg font-bold text-portal">Bộ công cụ soạn Toán</span>
            <nav aria-label="Điều hướng chính" className="flex min-w-0 flex-wrap gap-1 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:h-14 max-sm:flex-nowrap max-sm:border-t max-sm:border-border max-sm:bg-surface">
              {NAV.map(([href, label]) => (
                <Link key={href} href={href} aria-current={path.replace(/\/?$/, "/") === href ? "page" : undefined}
                  className="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium hover:bg-bg aria-[current=page]:bg-bg aria-[current=page]:text-portal max-sm:flex-1 max-sm:justify-center max-sm:px-1 max-sm:text-center max-sm:text-xs">{label}</Link>
              ))}
            </nav>
          </div>
        </header>
        <p className="border-b border-border bg-surface px-4 py-1 text-center text-sm text-muted print:hidden">Bản dùng thử. Mọi thứ bạn soạn chỉ nằm trong trình duyệt này, không gửi đi đâu.</p>
        <main className="mx-auto max-w-7xl p-4 print:max-w-none print:p-0">{children}</main>
      </div>
    </Providers>
  );
}
