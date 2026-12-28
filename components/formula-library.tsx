"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { APP_FORMULAS, findFormulas, LEVELS, type FormulaLevel, type FormulaVersion, type LibraryFormula, type StoredFormula } from "@/lib/formula-library";
import { checkLatex } from "@/lib/latex-check";
import { errorMessage } from "@/lib/messages";
import { Formula } from "./math";
import { Alert, Button, Input, Select } from "./ui";

type Entry = LibraryFormula & { stored?: StoredFormula };
type Form = Omit<LibraryFormula, "key"> & { visibility: StoredFormula["visibility"]; stored?: StoredFormula };
type Shelf = "all" | "favorites" | "mine";

const SHELVES: [Shelf, string][] = [["all", "Tất cả"], ["favorites", "Yêu thích"], ["mine", "Của tôi"]];
/** More than this at once is slow to draw and nobody reads it: the search narrows it. */
const SHOWN = 40;

/** Whole formulas to insert: the app's, the school's and one's own. `current` reads the formula being written. */
export function FormulaLibrary({ pick, current, disabled }: { pick: (latex: string) => void; current: () => string; disabled: boolean }) {
  const cache = useQueryClient();
  const found = useQuery({ queryKey: ["formulas"], queryFn: () => api<{ items: StoredFormula[]; favorites: string[] }>("formulas") });
  const [shelf, setShelf] = useState<Shelf>("all");
  const [filter, setFilter] = useState({ text: "", level: "", topic: "" });
  const [form, setForm] = useState<Form | null>(null);
  const [history, setHistory] = useState<{ of: StoredFormula; versions: FormulaVersion[] } | null>(null);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  const favorites = new Set(found.data?.favorites);
  const all: Entry[] = [...(found.data?.items ?? []).map((stored) => ({ ...stored, key: stored.id, stored })), ...APP_FORMULAS];
  const onShelf = all.filter((f) => (shelf === "favorites" ? favorites.has(f.key) : shelf === "mine" ? f.stored?.is_mine : true));
  const matches = findFormulas(onShelf, filter);
  const topics = [...new Set(all.filter((f) => !filter.level || f.level === filter.level).map((f) => f.topic))].sort((a, b) => a.localeCompare(b, "vi"));

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setFailure("");
    try {
      await work();
      await cache.invalidateQueries({ queryKey: ["formulas"] });
      return true;
    } catch (error) {
      setFailure(errorMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    const latex = current();
    const wrong = checkLatex(latex, true);
    if (wrong) return setFailure(`Chưa lưu được công thức đang soạn: ${wrong}`);
    setFailure("");
    setForm({ name: "", latex, level: (filter.level || "UPPER_SECONDARY") as FormulaLevel, topic: filter.topic, chapter: "", visibility: "PRIVATE" });
  };
  const save = async () => {
    const { stored, latex, level, visibility } = form!;
    const body = { name: form!.name.trim(), latex, level, topic: form!.topic.trim(), chapter: form!.chapter.trim(), visibility };
    if (!body.name || !body.topic) return setFailure("Hãy nhập tên và chủ đề của công thức.");
    if (await run(() => (stored ? api(`formulas/${stored.id}`, { method: "PUT", version: stored.row_version, body }) : api("formulas", { method: "POST", body })))) setForm(null);
  };
  const replaceLatex = () => {
    const latex = current();
    const wrong = checkLatex(latex, true);
    if (wrong) return setFailure(`Công thức đang soạn chưa dùng được: ${wrong}`);
    setFailure("");
    setForm({ ...form!, latex });
  };
  const remove = (stored: StoredFormula) =>
    confirm(`Xóa "${stored.name}" khỏi thư viện? Các tài liệu đã dùng công thức này không bị ảnh hưởng.`) && run(() => api(`formulas/${stored.id}`, { method: "DELETE", version: stored.row_version }));
  const star = (key: string) => run(() => api(`formulas/favorites/${encodeURIComponent(key)}`, { method: favorites.has(key) ? "DELETE" : "PUT" }));
  const openHistory = async (of: StoredFormula) => {
    setFailure("");
    try {
      setHistory({ of, versions: await api<FormulaVersion[]>(`formulas/${of.id}/versions`) });
    } catch (error) {
      setFailure(errorMessage(error));
    }
  };

  const small = "min-h-11 cursor-pointer rounded px-2 text-sm text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-55";
  const problems = failure && <Alert>{failure}</Alert>;

  if (form)
    return (
      <div role="group" aria-label={form.stored ? "Sửa công thức trong thư viện" : "Lưu vào thư viện"} className="flex flex-col gap-2 rounded-lg border border-border p-3">
        <div className="formula-line rounded-lg border border-dashed border-border px-3 py-1"><Formula latex={form.latex} display /></div>
        {form.stored && <Button variant="secondary" className="self-start" onClick={replaceLatex}>Thay bằng công thức đang soạn</Button>}
        <div className="grid gap-2 sm:grid-cols-2">
          <Input label="Tên công thức" maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Select label="Cấp học" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value as FormulaLevel })}>
            {Object.entries(LEVELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </Select>
          <Input label="Chủ đề" maxLength={100} list="formula-topics" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
          <Input label="Chương (không bắt buộc)" maxLength={100} value={form.chapter} onChange={(e) => setForm({ ...form, chapter: e.target.value })} />
          <Select label="Ai được dùng" value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value as Form["visibility"] })}>
            <option value="PRIVATE">Chỉ mình tôi</option>
            <option value="ORGANIZATION">Cả tổ chức</option>
          </Select>
          <datalist id="formula-topics">{topics.map((t) => <option key={t} value={t} />)}</datalist>
        </div>
        {problems}
        <div className="flex flex-wrap gap-2">
          <Button busy={busy} onClick={save}>Lưu vào thư viện</Button>
          <Button variant="secondary" onClick={() => { setForm(null); setFailure(""); }}>Quay lại</Button>
        </div>
      </div>
    );

  if (history)
    return (
      <div role="group" aria-label="Các phiên bản" className="flex max-h-72 flex-col gap-2 overflow-y-auto rounded-lg border border-border p-3">
        <p className="text-sm font-semibold">Các phiên bản của “{history.of.name}”</p>
        <ul className="flex flex-col gap-2">
          {history.versions.map((v) => (
            <li key={v.version_no} className="flex flex-wrap items-center gap-2 border-b border-border pb-2 text-sm">
              <span className="text-muted">Bản {v.version_no} · {new Date(v.created_at).toLocaleString("vi-VN")}</span>
              <div className="formula-line min-w-0 flex-1"><Formula latex={v.latex} /></div>
              <button type="button" className={small} disabled={disabled} onClick={() => pick(v.latex)}>Chèn bản này</button>
            </li>
          ))}
        </ul>
        <Button variant="secondary" className="self-start" onClick={() => setHistory(null)}>Quay lại</Button>
      </div>
    );

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Tìm công thức" placeholder="Tìm: định lí côsin, tích phân…" value={filter.text} className="min-h-11 min-w-0 flex-[2_1_12rem] rounded-lg border border-border bg-surface px-3"
          onChange={(e) => setFilter({ ...filter, text: e.target.value })} />
        <select aria-label="Cấp học" value={filter.level} className="min-h-11 rounded-lg border border-border bg-surface px-2 text-sm" onChange={(e) => setFilter({ ...filter, level: e.target.value, topic: "" })}>
          <option value="">Mọi cấp học</option>
          {Object.entries(LEVELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <select aria-label="Chủ đề" value={filter.topic} className="min-h-11 rounded-lg border border-border bg-surface px-2 text-sm" onChange={(e) => setFilter({ ...filter, topic: e.target.value })}>
          <option value="">Mọi chủ đề</option>
          {topics.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {SHELVES.map(([id, label]) => (
          <Button key={id} variant="secondary" aria-pressed={shelf === id} className="px-3 aria-pressed:border-portal aria-pressed:text-portal" onClick={() => setShelf(id)}>{label}</Button>
        ))}
        <Button variant="secondary" className="px-3 sm:ml-auto" disabled={!found.data} onClick={start}>+ Lưu công thức đang soạn</Button>
      </div>
      {!!found.error && <Alert tone="warning">Chưa tải được công thức cá nhân và yêu thích. <button type="button" className="cursor-pointer underline" onClick={() => found.refetch()}>Thử lại</button></Alert>}
      {problems}
      <ul aria-label="Công thức" className="flex max-h-56 flex-col overflow-y-auto rounded-lg border border-border">
        {matches.slice(0, SHOWN).map((f) => (
          <li key={f.key} className="flex flex-wrap items-center gap-x-2 border-b border-border px-2 py-1 last:border-0">
            <button type="button" disabled={disabled} title={`Chèn: ${f.name}`} onClick={() => pick(f.latex)}
              className="flex min-h-11 min-w-0 flex-[1_1_14rem] cursor-pointer flex-col items-start rounded px-1 text-left hover:bg-bg disabled:cursor-not-allowed disabled:opacity-55">
              <span className="text-sm font-medium">{f.name} <span className="font-normal text-muted">· {LEVELS[f.level]} · {f.chapter || f.topic}{f.stored && !f.stored.is_mine && " · dùng chung"}</span></span>
              <span className="formula-line max-w-full"><Formula latex={f.latex} /></span>
            </button>
            {f.stored?.is_mine && (
              <>
                <button type="button" className={small} aria-label={`Sửa ${f.name}`} onClick={() => setForm({ ...f.stored!, stored: f.stored })}>Sửa</button>
                {f.stored.version_no > 1 && <button type="button" className={small} aria-label={`Các bản cũ của ${f.name}`} onClick={() => openHistory(f.stored!)}>Bản cũ</button>}
                <button type="button" className={small} aria-label={`Xóa ${f.name}`} disabled={busy} onClick={() => remove(f.stored!)}>Xóa</button>
              </>
            )}
            <button type="button" className={`${small} min-w-11 text-lg`} aria-pressed={favorites.has(f.key)} aria-label={`Yêu thích ${f.name}`} disabled={!found.data || busy} onClick={() => star(f.key)}>{favorites.has(f.key) ? "★" : "☆"}</button>
          </li>
        ))}
        {matches.length === 0 && <li className="p-3 text-sm text-muted">{shelf === "mine" ? "Chưa có công thức nào của bạn. Soạn một công thức rồi bấm “Lưu công thức đang soạn”." : shelf === "favorites" && !filter.text ? "Chưa có công thức yêu thích. Bấm ☆ để đánh dấu." : "Không tìm thấy công thức nào."}</li>}
      </ul>
      {matches.length > SHOWN && <p className="text-xs text-muted">Đang hiện {SHOWN} trên {matches.length} công thức. Hãy tìm hoặc lọc để thu hẹp.</p>}
    </div>
  );
}
