"use client";

import { useEffect } from "react";

const QUESTION = "Bạn có thay đổi chưa lưu. Rời trang này?";

/**
 * Warns before closing or reloading the tab and before following a link inside the app.
 * Not covered: the browser's Back button and code that navigates by itself (organization switch, sign out).
 */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (link.getAttribute("href")!.startsWith("#") || confirm(QUESTION)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    addEventListener("beforeunload", warn);
    // Capture phase: runs before Next's Link handler.
    document.addEventListener("click", click, true);
    return () => {
      removeEventListener("beforeunload", warn);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);
}
