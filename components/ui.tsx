"use client";

// Small shadcn-style primitives: Tailwind on native elements, Radix only for the modal dialog.
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useId, useState } from "react";
import { errorMessage } from "@/lib/messages";
import { ApiError } from "@/lib/api";
import type { Status, Tone } from "@/lib/labels";

const BUTTON = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-55";
export const buttonClass = (variant: "primary" | "secondary" | "danger" | "ghost" = "primary") =>
  `${BUTTON} ${
    {
      primary: "bg-primary text-on-primary hover:brightness-110",
      secondary: "border border-border bg-surface hover:bg-bg",
      danger: "border border-danger text-danger bg-surface hover:bg-bg",
      ghost: "text-primary hover:underline px-2",
    }[variant]
  }`;

export function Button({ variant, className = "", type = "button", busy, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Parameters<typeof buttonClass>[0]; busy?: boolean }) {
  return (
    <button type={type} {...props} disabled={props.disabled || busy} aria-busy={busy} className={`${buttonClass(variant)} ${className}`}>
      {busy ? "Đang xử lý…" : children}
    </button>
  );
}

const CONTROL = "w-full min-h-11 rounded-lg border border-border bg-surface px-3 py-2 text-base aria-[invalid=true]:border-danger";

type FieldProps = { label: string; error?: string; hint?: string };

function Field({ label, error, hint, children }: FieldProps & { children: (ids: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => React.ReactNode }) {
  const id = useId();
  const described = error || hint ? `${id}-note` : undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": described })}
      {(error || hint) && (
        <p id={described} className={`text-sm ${error ? "text-danger" : "text-muted"}`}>{error ? `⚠ ${error}` : hint}</p>
      )}
    </div>
  );
}

export function Input({ label, error, hint, ...props }: FieldProps & React.InputHTMLAttributes<HTMLInputElement>) {
  return <Field label={label} error={error} hint={hint}>{(ids) => <input {...ids} {...props} className={CONTROL} />}</Field>;
}
export function Textarea({ label, error, hint, ...props }: FieldProps & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <Field label={label} error={error} hint={hint}>{(ids) => <textarea rows={3} {...ids} {...props} className={CONTROL} />}</Field>;
}
export function Select({ label, error, hint, children, ...props }: FieldProps & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <Field label={label} error={error} hint={hint}>{(ids) => <select {...ids} {...props} className={CONTROL}>{children}</select>}</Field>;
}

export function Card({ title, actions, children, className = "" }: { title?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-border bg-surface p-4 sm:p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-semibold">{title}</h2>}
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, actions }: { title: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold break-words min-w-0">{title}</h1>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const TONE: Record<Tone, string> = { info: "text-info", success: "text-success", warning: "text-warning", danger: "text-danger", neutral: "text-neutral" };

export function Badge({ status, fallback }: { status?: Status; fallback?: string }) {
  if (!status) return <span>{fallback}</span>;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border border-current px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${TONE[status.tone]}`}>
      <span aria-hidden>{status.icon}</span>
      {status.label}
    </span>
  );
}

export function Alert({ tone = "danger", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={`rounded-lg border border-current bg-surface p-3 text-sm ${TONE[tone]}`}>
      <span aria-hidden>{tone === "success" ? "✓ " : tone === "info" ? "ⓘ " : "⚠ "}</span>
      {children}
    </div>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div role="status" className="flex flex-col gap-2">
      <span className="sr-only">Đang tải…</span>
      {Array.from({ length: lines }, (_, i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-border/60" />)}
    </div>
  );
}

export function Empty({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-6 text-center text-muted">
      <p>{children}</p>
      {action}
    </div>
  );
}

export function ErrorPanel({ error, retry }: { error: unknown; retry?: () => void }) {
  const code = error instanceof ApiError ? error.code : "";
  if (code === "FORBIDDEN" || code === "TENANT_ACCESS_DENIED")
    return <Empty>⛔ Bạn không có quyền xem nội dung này. Hãy liên hệ quản trị.</Empty>;
  if (code === "NOT_FOUND") return <Empty>Không tìm thấy nội dung. Có thể đã bị xóa hoặc bạn không được xem.</Empty>;
  return (
    <div className="flex flex-col items-start gap-2">
      <Alert>{errorMessage(error)}</Alert>
      {retry && <Button variant="secondary" onClick={retry}>Thử lại</Button>}
    </div>
  );
}

/** Renders the loading, error and empty states of a query before the content. */
export function Load<T>({ query, empty, isEmpty, children }: {
  query: { data: T | undefined; error: unknown; refetch: () => unknown };
  empty?: React.ReactNode;
  isEmpty?: (data: T) => boolean;
  children: (data: T) => React.ReactNode;
}) {
  if (query.data === undefined) return query.error ? <ErrorPanel error={query.error} retry={() => query.refetch()} /> : <Skeleton />;
  // Keep showing what we have when a refetch fails.
  return (
    <>
      {query.error ? <ErrorPanel error={query.error} retry={() => query.refetch()} /> : null}
      {isEmpty?.(query.data) ? empty : children(query.data)}
    </>
  );
}

export function Modal({ title, open, onClose, wide, children }: { title: string; open: boolean; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Content aria-describedby={undefined} className={`fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto rounded-t-2xl border border-border bg-surface p-4 text-text sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 ${wide ? "sm:w-[min(52rem,92vw)]" : "sm:w-[min(36rem,92vw)]"} sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-6`}>
          <div className="mb-3 flex items-start justify-between gap-3">
            <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Close aria-label="Đóng" className="min-h-11 min-w-11 cursor-pointer text-xl">✕</Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1) return null;
  return (
    <nav aria-label="Phân trang" className="mt-3 flex items-center justify-between gap-2">
      <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Trước</Button>
      <span className="text-sm text-muted">Trang {page}/{pages} · {total} mục</span>
      <Button variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Sau →</Button>
    </nav>
  );
}

/** A success message that goes away by itself. */
export function useToast() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4500);
    return () => clearTimeout(timer);
  }, [message]);
  const toast = (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-60 flex justify-center px-4 sm:bottom-6">
      {message && <div className="rounded-lg bg-text px-4 py-3 text-sm text-surface shadow-lg">✓ {message}</div>}
    </div>
  );
  return [toast, setMessage] as const;
}
