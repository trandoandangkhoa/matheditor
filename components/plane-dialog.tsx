"use client";

import { useEffect, useRef, useState } from "react";
import {
  cleanText, COLOURS, MAX_OBJECTS, newPlane, nextId, nextName, parseInput, parsePlane, removeObject, tickStep, toNumber,
  type Colour, type Plane, type PlaneObject, type PlanePoint, type View,
} from "@/lib/plane";
import { clear, draw, loadJxg, openBoard, type Board, type Element } from "./plane-draw";
import { BROKEN_SOURCE, DrawingFooter, useDrawingInsert, type DrawingDialogProps } from "./solid-dialog";
import { Alert, Button, Input, Modal } from "./ui";

type Tool = "move" | "point" | "segment" | "line" | "polygon" | "circle" | "angle" | "graph" | "text";
const TOOLS: [Tool, string, string, string][] = [
  ["move", "Di chuyển", "M6 4l12 8-5.5 1L10 19z", "Kéo điểm và chữ để dời; kéo nền để dời khung nhìn."],
  ["point", "Điểm", "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0", "Bấm vào chỗ đặt điểm."],
  ["segment", "Đoạn thẳng", "M6 18 18 6M4 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M16 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0", "Chọn hai đầu đoạn thẳng."],
  ["line", "Đường thẳng", "M3 21 21 3", "Chọn hai điểm mà đường thẳng đi qua."],
  ["polygon", "Đa giác", "M12 4l8 6-3 9H7l-3-9z", "Chọn lần lượt các đỉnh, rồi chọn lại đỉnh đầu hoặc bấm Xong đa giác."],
  ["circle", "Đường tròn", "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0", "Chọn tâm, rồi một điểm trên đường tròn."],
  ["angle", "Góc", "M20 19H4L16 5M10.5 19a7 7 0 0 0-2-5", "Chọn điểm trên cạnh thứ nhất, đỉnh, rồi điểm trên cạnh thứ hai."],
  ["graph", "Đồ thị", "M4 4v16h16M7 16c3 0 3-9 6-9s3 5 6 5", "Nhập hàm số ở ô bên cạnh."],
  ["text", "Chữ", "M5 6h14M12 6v13", "Bấm vào chỗ đặt chữ."],
];
const NEEDS: Partial<Record<Tool, number>> = { segment: 2, line: 2, circle: 2, angle: 3, polygon: 20 };
const COLOUR_NAMES: Record<Colour, string> = { black: "Đen", blue: "Xanh dương", red: "Đỏ", green: "Xanh lá", gray: "Xám" };
const WIDTHS: [string, number][] = [["Nhỏ", 240], ["Vừa", 420], ["Rộng hết trang", 640]];
const CONTROL = "min-h-11 w-full min-w-0 rounded-lg border border-border bg-surface px-2 text-sm";

const round = (v: number) => Math.round(v * 1e4) / 1e4;

/** Takes a value when the field is left or Enter is pressed: one step of undo, and half-typed text stays. */
function Field({ label, value, commit }: { label: string; value: string; commit: (text: string) => void }) {
  const take = (input: HTMLInputElement) => {
    if (input.value !== value) commit(input.value);
    input.value = value; // Shown again if refused; a new value remounts the field.
  };
  return (
    <label className="flex min-w-0 flex-col text-xs">
      {label}
      <input key={value} className={CONTROL} defaultValue={value} spellCheck={false}
        onBlur={(e) => take(e.target)} onKeyDown={(e) => e.key === "Enter" && take(e.currentTarget)} />
    </label>
  );
}

/** Plane figures and graphs (design HinhVe). */
export function PlaneDialog(props: DrawingDialogProps & { graph?: boolean }) {
  const [restored] = useState(() => (props.initial ? parsePlane(props.initial.drawing) : null));
  const [plane, setPlane] = useState<Plane>(() => restored ?? newPlane());
  const [history, setHistory] = useState<Plane[]>([]);
  const [tool, setTool] = useState<Tool>(props.graph || !props.initial ? (props.graph ? "graph" : "point") : "move");
  const [picked, setPicked] = useState<string[]>([]);
  const [free, setFree] = useState(false);
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const [caption, setCaption] = useState(props.initial?.caption ?? "");
  const [width, setWidth] = useState(props.initial?.width_hint ?? 420);
  const [ready, setReady] = useState<"loading" | "ready" | "failed">("loading");
  const figure = useRef<SVGSVGElement>(null);
  const form = useDrawingInsert(figure, { ...props, insert: (result) => props.insert({ ...result, caption: caption.trim() || undefined }) }, "", "");

  const box = useRef<HTMLDivElement>(null);
  const jxg = useRef<Awaited<ReturnType<typeof loadJxg>>>(null);
  const board = useRef<Board>(null);
  const keep = useRef(0);
  const shown = useRef<{ movable: Map<string, Element>; points: Map<string, () => [number, number]> }>(null);
  const redraw = useRef(() => {});
  const click = useRef<(x: number, y: number, exact: boolean) => void>(() => {});
  const release = useRef<(exact: boolean) => void>(() => {});

  const commit = (next: Partial<Plane>) => {
    setHistory((h) => [...h.slice(-49), plane]);
    setPlane({ ...plane, ...next });
  };
  const undo = () => {
    const last = history.at(-1);
    if (!last) return;
    setHistory(history.slice(0, -1));
    setPlane(last);
    setPicked([]);
  };
  const change = (id: string, patch: Record<string, unknown>) => commit({
    objects: plane.objects.map((o) => {
      if (o.id !== id) return o;
      const next = { ...o, ...patch } as Record<string, unknown>;
      // The stored format has no false flags and no empty labels.
      for (const key of Object.keys(patch)) if (patch[key] === undefined || patch[key] === false || patch[key] === "") delete next[key];
      return next as PlaneObject;
    }),
  });

  const snap = (v: number, exact: boolean) => {
    const b = board.current!;
    const [x0, , x1] = b.getBoundingBox();
    const step = tickStep(x1 - x0, b.canvasWidth);
    return free || exact ? round(v) : Math.round(Math.round(v / step) * step * 1e6) / 1e6;
  };

  /** Adds objects and, for a tool that joins points, takes `id` as the next one. */
  const pick = (id: string, objects = plane.objects) => {
    const need = NEEDS[tool]!;
    let chosen = picked;
    if (!chosen.includes(id)) chosen = [...chosen, id];
    else if (!(tool === "polygon" && id === chosen[0] && chosen.length >= 3)) return;
    const closed = tool === "polygon" ? chosen === picked || chosen.length === need : chosen.length === need;
    if (!closed || objects.length >= MAX_OBJECTS) {
      setPicked(chosen);
      if (objects !== plane.objects) commit({ objects });
      return;
    }
    finish(chosen, objects);
  };
  const finish = (chosen: string[], objects = plane.objects) => {
    const id = nextId(objects);
    const [a, b, c] = chosen;
    const made: PlaneObject =
      tool === "polygon" ? { id, kind: "polygon", points: chosen }
      : tool === "circle" ? { id, kind: "circle", center: a, through: b }
      : tool === "angle" ? { id, kind: "angle", a, b, c, show_value: true }
      : { id, kind: tool as "segment" | "line", a, b };
    setPicked([]);
    commit({ objects: [...objects, made] });
  };

  useEffect(() => {
    click.current = (x, y, exact) => {
      // A drag too short to tell from a click still moved the point.
      if (tool === "move") return release.current(exact);
      if (tool === "graph" || plane.objects.length >= MAX_OBJECTS) return;
      const id = nextId(plane.objects);
      if (tool === "text") {
        commit({ objects: [...plane.objects, { id, kind: "text", x: snap(x, exact), y: snap(y, exact), text: "Chữ" }] });
        return setTool("move");
      }
      const b = board.current!;
      const [x0, , x1] = b.getBoundingBox();
      const unit = (x1 - x0) / b.canvasWidth;
      const [sx, sy] = [snap(x, exact), snap(y, exact)];
      // A point under the finger, or where this one would land: never two points in one place.
      const near = [...shown.current!.points].find(([, at]) => Math.hypot(at()[0] - x, at()[1] - y) < 16 * unit || Math.hypot(at()[0] - sx, at()[1] - sy) < unit)?.[0];
      if (near) return tool === "point" ? undefined : pick(near);
      const name = nextName(plane.objects);
      const point: PlanePoint = { id, kind: "point", x: sx, y: sy, ...(name ? { label: name } : {}) };
      if (tool === "point") commit({ objects: [...plane.objects, point] });
      else pick(id, [...plane.objects, point]);
    };
    release.current = (exact) => {
      let moved = false;
      const objects = plane.objects.map((o) => {
        const element = shown.current?.movable.get(o.id);
        if (!element || (o.kind !== "point" && o.kind !== "text")) return o;
        const [x, y] = [element.X(), element.Y()];
        if (Math.abs(x - o.x) < 1e-9 && Math.abs(y - o.y) < 1e-9) return o;
        moved = true;
        return { ...o, x: snap(x, exact), y: snap(y, exact) };
      });
      if (moved) commit({ objects });
    };
    redraw.current = () => {
      if (!board.current) return;
      clear(board.current, keep.current);
      shown.current = draw(board.current, plane, { move: tool === "move", picked });
    };
    if (ready === "ready") redraw.current();
  });

  useEffect(() => {
    const host = box.current!;
    let live = true;
    let frame = 0;
    let down: { x: number; y: number; id: number } | null = null;
    const press = (e: PointerEvent) => {
      // A second finger is a pinch, not a click.
      down = down && down.id !== e.pointerId ? null : { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const lift = (e: PointerEvent) => {
      const from = down;
      down = null;
      if (!board.current) return;
      const exact = e.altKey || e.shiftKey;
      if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return release.current(exact);
      const rect = host.getBoundingClientRect();
      const [x0, y1, x1, y0] = board.current.getBoundingBox();
      click.current(x0 + ((e.clientX - rect.left) / rect.width) * (x1 - x0), y1 - ((e.clientY - rect.top) / rect.height) * (y1 - y0), exact);
    };
    host.addEventListener("pointerdown", press, true);
    host.addEventListener("pointerup", lift, true);
    loadJxg()
      .then((JXG) => {
        if (!live) return;
        jxg.current = JXG;
        const made = openBoard(JXG, host, plane.view, true);
        board.current = made;
        keep.current = made.objectsList.length;
        // Grid, ticks and graphs are computed for what is in view.
        made.on("boundingbox", () => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => redraw.current());
        });
        setReady("ready");
      })
      .catch(() => live && setReady("failed"));
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      host.removeEventListener("pointerdown", press, true);
      host.removeEventListener("pointerup", lift, true);
      if (board.current) jxg.current!.JSXGraph.freeBoard(board.current);
      board.current = null;
    };
    // The board is made once; what it shows follows `redraw`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const add = () => {
    const made = parseInput(typed);
    if (!made || plane.objects.length >= MAX_OBJECTS) return setWrong(true);
    const label = made.kind === "point" ? (made.label ?? nextName(plane.objects)) : undefined;
    commit({ objects: [...plane.objects, { id: nextId(plane.objects), ...made, ...(label ? { label } : {}) } as PlaneObject] });
    setTyped("");
    setWrong(false);
  };

  const source = (): Plane => ({ ...plane, view: (board.current?.getBoundingBox() ?? plane.view).map(round) as View });

  const submit = async () => {
    const drawing = source();
    if (!parsePlane(drawing)) return setWrong(true);
    // A second board at the size of the picture: no selection, no dark mode, whatever the size of the screen.
    const height = (width * 3) / 4;
    const host = document.createElement("div");
    host.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px`;
    document.body.append(host);
    const JXG = jxg.current!;
    const made = openBoard(JXG, host, drawing.view, false);
    try {
      draw(made, drawing);
      const svg = host.querySelector("svg")!;
      svg.querySelector("foreignObject")?.remove();
      figure.current = svg;
      await form.send(drawing, width, height);
    } finally {
      JXG.JSXGraph.freeBoard(made);
      host.remove();
    }
  };

  const nameOf = (id: string) => plane.objects.find((o) => o.id === id)?.label ?? id;
  const title = (o: PlaneObject) => {
    switch (o.kind) {
      case "point": return `Điểm ${o.label ?? ""} (${String(o.x).replace(".", ",")}; ${String(o.y).replace(".", ",")})`;
      case "segment": return `Đoạn thẳng ${nameOf(o.a)}${nameOf(o.b)}`;
      case "line": return `Đường thẳng ${nameOf(o.a)}${nameOf(o.b)}`;
      case "polygon": return `Đa giác ${o.points.map(nameOf).join("")}`;
      case "circle": return `Đường tròn tâm ${nameOf(o.center)}`;
      case "angle": return `Góc ${nameOf(o.a)}${nameOf(o.b)}${nameOf(o.c)}`;
      case "graph": return `y = ${o.expr}`;
      case "vline": return `x = ${String(o.x).replace(".", ",")}`;
      case "text": return `Chữ “${o.text}”`;
    }
  };
  const numberField = (o: PlaneObject, key: string, label: string, value: number) => (
    <Field label={label} value={String(value).replace(".", ",")} commit={(text) => {
      const n = toNumber(text);
      if (n !== null) change(o.id, { [key]: n });
    }} />
  );
  const tick = (label: string, on: boolean, set: (on: boolean) => void) => (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" className="size-5" checked={on} onChange={(e) => set(e.target.checked)} />{label}
    </label>
  );
  const hint = TOOLS.find((t) => t[0] === tool)![3];

  return (
    <Modal open wide title="Vẽ hình và đồ thị" onClose={() => (history.length && !form.busy && !window.confirm("Bỏ hình đang vẽ?") ? undefined : form.onClose())}>
      <div className="flex flex-col gap-3" onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "z" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
          e.preventDefault();
          undo();
        }
      }}>
        {props.initial && !restored && <Alert>{BROKEN_SOURCE}</Alert>}
        <div role="toolbar" aria-label="Công cụ vẽ" className="flex flex-wrap gap-1">
          {TOOLS.map(([key, name, icon]) => (
            <button key={key} type="button" aria-pressed={key === tool} onClick={() => { setTool(key); setPicked([]); }}
              className={`flex min-h-11 min-w-16 cursor-pointer flex-col items-center rounded-lg border px-2 py-1 text-xs ${key === tool ? "border-portal text-portal font-semibold" : "border-border"}`}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
              {name}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="flex min-w-0 flex-col gap-2">
            {/* Always light, as the picture will be. */}
            <div ref={box} role="img" aria-label={form.alt || "Vùng vẽ"} className="aspect-[4/3] w-full touch-none overflow-hidden rounded-lg border border-border" style={{ background: "#ffffff" }} />
            {ready === "loading" && <p role="status" className="text-sm">Đang tải bộ vẽ hình…</p>}
            {ready === "failed" && <Alert>Không tải được bộ vẽ hình. Hãy đóng rồi mở lại.</Alert>}
            <p role="status" className="text-xs text-muted">{hint}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" disabled={!history.length} onClick={undo}>Hoàn tác</Button>
              <Button variant="secondary" aria-label="Phóng to" onClick={() => board.current?.zoomIn()}>+</Button>
              <Button variant="secondary" aria-label="Thu nhỏ" onClick={() => board.current?.zoomOut()}>−</Button>
              <Button variant="secondary" onClick={() => board.current?.setBoundingBox(newPlane().view, true)}>Về gốc tọa độ</Button>
              {tool === "polygon" && <Button disabled={picked.length < 3} onClick={() => finish(picked)}>Xong đa giác</Button>}
              {tick("Lưới", plane.grid, (grid) => commit({ grid }))}
              {tick("Trục tọa độ", plane.axes, (axes) => commit({ axes }))}
              {tick("Đặt tự do (không bám lưới)", free, setFree)}
            </div>
          </div>

          <aside aria-label="Đối tượng trong hình" className="flex min-w-0 flex-col gap-2">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input label="Nhập hàm số hoặc điểm" placeholder="y = x^2 − 3x + 2" autoFocus={props.graph} value={typed} spellCheck={false}
                  onChange={(e) => { setTyped(e.target.value); setWrong(false); }} onKeyDown={(e) => e.key === "Enter" && add()} />
              </div>
              <Button disabled={!typed.trim()} onClick={add}>Vẽ</Button>
            </div>
            <p className={`text-xs ${wrong ? "text-danger" : "text-muted"}`} role={wrong ? "alert" : undefined}>
              {wrong ? "⚠ Chưa vẽ được. " : ""}Ví dụ: y = (2x-1)/(x+1), x = -1, I(-1; 2)
            </p>
            <h3 className="text-sm font-semibold">Đối tượng trong hình</h3>
            {!plane.objects.length && <p className="text-sm text-muted">Chưa có gì.</p>}
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
              {plane.objects.map((o) => (
                <li key={o.id} className="rounded-lg border border-border px-2">
                  <div className="flex items-center gap-2">
                    <input type="checkbox" className="size-5 shrink-0" aria-label={`Hiện ${title(o)}`} checked={!o.hidden} onChange={(e) => change(o.id, { hidden: !e.target.checked || undefined })} />
                    <span aria-hidden="true" className="size-3 shrink-0 rounded-full ring-1 ring-muted" style={{ background: COLOURS[o.color ?? (o.kind === "graph" ? "blue" : "black")] }} />
                    <details className="min-w-0 flex-1">
                      <summary className="min-h-11 cursor-pointer content-center text-sm break-words">{title(o)}</summary>
                      <div className="grid grid-cols-2 gap-2 pb-2">
                        {(o.kind === "point" || o.kind === "text") && <>{numberField(o, "x", "Hoành độ x", o.x)}{numberField(o, "y", "Tung độ y", o.y)}</>}
                        {o.kind === "vline" && numberField(o, "x", "x bằng", o.x)}
                        {o.kind === "graph" && (
                          <div className="col-span-2"><Field label="Hàm số y =" value={o.expr} commit={(text) => {
                            const made = parseInput(`y=${text}`);
                            if (made?.kind === "graph") change(o.id, { expr: made.expr });
                          }} /></div>
                        )}
                        {o.kind === "text" && (
                          <div className="col-span-2"><Field label="Nội dung" value={o.text} commit={(text) => cleanText(text, 100) && change(o.id, { text: cleanText(text, 100) })} /></div>
                        )}
                        <Field label="Tên hiện trên hình" value={o.label ?? ""} commit={(text) => change(o.id, { label: cleanText(text) })} />
                        <label className="flex flex-col text-xs">
                          Màu
                          <select className={CONTROL} value={o.color ?? (o.kind === "graph" ? "blue" : "black")} onChange={(e) => change(o.id, { color: e.target.value })}>
                            {Object.entries(COLOUR_NAMES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                          </select>
                        </label>
                        {o.kind !== "point" && o.kind !== "text" && tick("Nét đứt", !!o.dash, (dash) => change(o.id, { dash }))}
                        {o.kind === "polygon" && tick("Tô nền", !!o.fill, (fill) => change(o.id, { fill }))}
                        {o.kind === "angle" && tick("Ghi số đo", !!o.show_value, (show_value) => change(o.id, { show_value }))}
                      </div>
                    </details>
                    {o.kind === "point" && NEEDS[tool] && <Button variant="secondary" aria-label={`Chọn ${title(o)}`} aria-pressed={picked.includes(o.id)} onClick={() => pick(o.id)}>Chọn</Button>}
                    <button type="button" aria-label={`Xóa ${title(o)}`} className="min-h-11 min-w-11 shrink-0 cursor-pointer text-danger"
                      onClick={() => { commit({ objects: removeObject(plane.objects, o.id) }); setPicked([]); }}>✕</button>
                  </div>
                </li>
              ))}
            </ul>
            <Input label="Chú thích dưới hình" maxLength={500} value={caption} onChange={(e) => setCaption(e.target.value)} />
            <fieldset className="flex flex-wrap gap-x-3">
              <legend className="text-sm font-medium">Cỡ hình trên trang</legend>
              {WIDTHS.map(([name, value]) => (
                <label key={name} className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="radio" name="drawing-width" className="size-5" checked={width === value} onChange={() => setWidth(value)} />{name}
                </label>
              ))}
            </fieldset>
          </aside>
        </div>
        <DrawingFooter form={form} valid={ready === "ready" && plane.objects.length > 0} submit={submit} />
      </div>
    </Modal>
  );
}
