"use client";

import { useEffect, useId, useRef, useState } from "react";

/** A button that opens a small box under it. The browser closes it on Escape and on a click elsewhere. */
export function Popup({ name, className, button, disabled, children }: {
  name: string; className?: string; button: React.ReactNode; disabled?: boolean; children: (close: () => void) => React.ReactNode;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const [at, el] = [opener.current!.getBoundingClientRect(), box.current!];
    el.style.left = `${Math.max(8, Math.min(at.left, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${at.bottom + 4}px`;
    el.style.maxHeight = `${innerHeight - at.bottom - 12}px`;
    el.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }, [open]);

  const move = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...box.current!.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  };

  return (
    <>
      <button ref={opener} type="button" popoverTarget={id} aria-label={name} title={name} aria-expanded={open} disabled={disabled} className={className}
        onMouseDown={(e) => e.preventDefault() /* Keep the selection in the text. */}>{button}</button>
      <div ref={box} id={id} popover="auto" role="group" aria-label={name} onKeyDown={move} onToggle={(e) => setOpen(e.newState === "open")}
        className="fixed inset-auto m-0 overflow-y-auto rounded-lg border border-border bg-surface p-1 text-text shadow-xl">
        {open && children(() => document.getElementById(id)?.hidePopover())}
      </div>
    </>
  );
}

export type Entry = { name: string; run: () => void; keys?: string; disabled?: boolean } | null;

/** The lines of a menu; null draws a line between two groups. */
export function Entries({ entries, close }: { entries: Entry[]; close: () => void }) {
  return entries.map((entry, i) => entry ? (
    <button key={entry.name} type="button" disabled={entry.disabled} onClick={() => { close(); entry.run(); }}
      className="flex min-h-10 w-full min-w-60 cursor-pointer items-center justify-between gap-6 rounded-md px-3 text-left text-sm hover:bg-bg focus-visible:bg-bg disabled:cursor-not-allowed disabled:opacity-55">
      {entry.name}{entry.keys && <kbd className="font-sans text-xs text-muted">{entry.keys}</kbd>}
    </button>
  ) : <hr key={i} className="my-1 border-border" />);
}
