"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import type { DocNode, Paper } from "./doc-nodes";

export type Doc = { id: string; title: string; content: DocNode; paper: Paper; row_version: number };
export type SaveState = "saved" | "waiting" | "saving" | "failed" | "conflict";

/** The document this browser had open last. */
export const LAST = "mp.document";
export const remember = (id: string) => {
  try {
    localStorage.setItem(LAST, id);
  } catch {
    // Private window: the next visit starts with the newest document.
  }
};

/** Keeps a document as it is written. `read` gives it as it is now; `fresh` is one that is not stored yet but should be. */
export function useSaving({ id, version: first, fresh, read }: { id: string; version: number; fresh: boolean; read: () => Omit<Doc, "id" | "row_version"> | null }) {
  const [state, setState] = useState<SaveState>(fresh ? "waiting" : "saved");
  const version = useRef(first);
  /** Counts changes; what is stored holds those up to `kept`. */
  const edits = useRef(fresh ? 1 : 0);
  const kept = useRef(0);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });

  /** Stores what is not stored yet; false when that did not work. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    if (edits.current === kept.current) return Promise.resolve(true);
    return (running.current ??= (async () => {
      try {
        // Again for what was typed meanwhile.
        while (edits.current !== kept.current) {
          setState("saving");
          const now = edits.current;
          const body = latest.current();
          if (!body) return false;
          version.current = (await api<{ row_version: number }>(`documents/${id}`, { method: "PUT", version: version.current, body })).row_version;
          kept.current = now;
        }
        remember(id);
        setState("saved");
        return true;
      } catch (error) {
        setState(error instanceof ApiError && error.status === 412 ? "conflict" : "failed");
        return false;
      }
    })().finally(() => (running.current = null)));
  }, [id]);

  const changed = useCallback(() => {
    edits.current++;
    // Another tab has changed the document: going on would write over that.
    setState((s) => (s === "conflict" ? s : "waiting"));
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 800);
  }, [flush]);

  useEffect(() => {
    if (fresh) timer.current = setTimeout(flush, 100);
    const leave = () => void flush();
    addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", leave);
    return () => {
      clearTimeout(timer.current);
      removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", leave);
    };
  }, [flush, fresh]);

  return { state, changed, flush };
}
