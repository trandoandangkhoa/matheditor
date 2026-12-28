"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "./auth";
import { draftPrefix, draftsOf, putDraft, type Saved } from "./draft-store";
import { useMe } from "./queries";

/**
 * Keeps a copy of unsaved work in this browser while it is written, and finds what an earlier page left behind
 * (a crash, a closed tab, a dead battery). Each open page writes its own copy, so two tabs never overwrite one another.
 */
export function useDraftCopy<T>({ target, value, dirty, rowVersion }: {
  target: string; value: T; dirty: boolean; rowVersion: React.RefObject<number | undefined>;
}) {
  const me = useMe();
  const { session } = useAuth();
  const organization = session.status === "ready" ? session.organization?.id : undefined;
  const [slot] = useState(() => Math.random().toString(36).slice(2));
  const prefix = me.data && organization ? draftPrefix(me.data.id, organization, target) : null;
  const own = prefix && prefix + slot;
  const [left, setLeft] = useState<{ key: string; saved: Saved<T> }[]>([]);
  /** When the copy was last written; "failed" when the browser refused it. */
  const [kept, setKept] = useState<number | "failed" | null>(null);
  const finished = useRef(false);
  const latest = useRef({ value, dirty });
  useEffect(() => {
    latest.current = { value, dirty };
  });

  // A copy whose page is still open is not left behind: that page holds a lock with its name. Without the Lock API
  // (plain http) the copies of other open tabs are offered too.
  useEffect(() => {
    if (!prefix || !own) return;
    let live = true;
    let release = () => {};
    const open = new Promise<void>((resolve) => (release = resolve));
    navigator.locks?.request(own, () => open);
    Promise.resolve(navigator.locks?.query()).then((locks) => {
      const held = new Set(locks?.held?.map((l) => l.name));
      if (live) setLeft(draftsOf<T>(localStorage, prefix).filter((d) => d.key !== own && !held.has(d.key)));
    }, () => {});
    return () => {
      live = false;
      release();
    };
  }, [prefix, own]);

  const write = useCallback(() => {
    if (!own || finished.current) return;
    if (latest.current.dirty) {
      const at = Date.now();
      setKept(putDraft(localStorage, own, { at, rowVersion: rowVersion.current, value: latest.current.value }) ? at : "failed");
    } else {
      localStorage.removeItem(own);
      setKept(null);
    }
  }, [own, rowVersion]);

  useEffect(() => {
    const timer = setTimeout(write, 800);
    return () => clearTimeout(timer);
  }, [value, dirty, write]);

  // The last keystrokes, when the page goes away before the timer.
  useEffect(() => {
    addEventListener("pagehide", write);
    document.addEventListener("visibilitychange", write);
    return () => {
      removeEventListener("pagehide", write);
      document.removeEventListener("visibilitychange", write);
      // Not when signing out has just cleared the copies.
      if (own && localStorage.getItem(own)) write();
    };
  }, [own, write]);

  return {
    left,
    kept,
    /** Forgets a copy left behind: it was taken over or is not wanted. */
    drop: (key: string) => {
      localStorage.removeItem(key);
      setLeft((all) => all.filter((d) => d.key !== key));
    },
    /** The work is on the server: this page's copy goes, and no late write brings it back. */
    finish: () => {
      finished.current = true;
      if (own) localStorage.removeItem(own);
    },
  };
}
