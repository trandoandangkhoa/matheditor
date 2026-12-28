"use client";

import { Providers } from "@/components/providers";
import { install } from "./backend";

// Before the first call of any page.
if (typeof window !== "undefined") install();

export function Frame({ children }: { children: React.ReactNode }) {
  return <Providers><div data-portal="teacher">{children}</div></Providers>;
}