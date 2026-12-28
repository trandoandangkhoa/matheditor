"use client";

import { useRef, useState } from "react";
import { errorMessage } from "@/lib/messages";
import {
  describe, FONT, formatNames, hasB, HEIGHT, isAngle, isPyramid, isRound, nameOf, newSolid, nextPointId, parseNames, parseSolid,
  prune, removePoint, scene, SHAPES, DEFAULT_NAMES, toSource, WIDTH, wrapTurn, type Shape, type Show, type Solid,
} from "@/lib/solid";
import { svgToPng } from "@/lib/svg-png";
import { Alert, Button, Input, Modal, Select, Textarea } from "./ui";

export type DrawingDialogProps = {
  initial?: { drawing: unknown; alt: string; caption?: string; width_hint?: number };
  insert: (result: { drawing: object; png: Blob; alt: string; caption?: string; width_hint: number }) => Promise<void>;
  close: () => void;
};

/**
 * What the drawing dialogs share: the description that follows the figure until edited, and "Chèn vào đề".
 * The dialog closes itself once `insert` has succeeded.
 */
export function useDrawingInsert(
  figure: React.RefObject<SVGSVGElement | null>, { initial, insert, close }: DrawingDialogProps, restoredAlt: string | null, described: string,
) {
  const [written, setWritten] = useState<string | null>(initial?.alt && restoredAlt !== null && initial.alt !== restoredAlt ? initial.alt : null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const alt = written ?? described;

  const send = async (drawing: object, width: number, height: number) => {
    setBusy(true);
    setFailure(null);
    try {
      const png = await svgToPng(figure.current!, width, height);
      await insert({ drawing, png, alt: alt.trim(), caption: initial?.caption, width_hint: Math.min(width, 4000) }); // 4000 is the most a block takes
      close();
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return { alt, setAlt: setWritten, busy, failure, send, onClose: () => { if (!busy) close(); } };
}

export function DrawingFooter({ form, valid, submit }: { form: ReturnType<typeof useDrawingInsert>; valid: boolean; submit: () => void }) {
  return (
    <>
      <Textarea label="Mô tả hình cho học sinh khiếm thị (bắt buộc)" maxLength={500} required value={form.alt}
        onChange={(e) => form.setAlt(e.target.value)} hint="Đừng ghi đáp án vào đây." />
      {form.failure && <Alert>{form.failure}</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={form.busy} onClick={form.onClose}>Hủy</Button>
        <Button busy={form.busy} disabled={!valid || !form.alt.trim()} onClick={submit}>Chèn vào đề</Button>
      </div>
    </>
  );
}

export const BROKEN_SOURCE = "Không mở được hình đã lưu. Bạn đang vẽ một hình mới.";

const SHAPE_NAMES: Record<Shape, [string, string]> = {
  pyramid4: ["Chóp tứ giác", "M12 3 3 17l6 4 12-4zM12 3 9 21"],
  pyramid3: ["Chóp tam giác", "M12 3 4 18l9 3 7-6zM12 3l1 18"],
  prism3: ["Lăng trụ tam giác", "M4 7l6 3 10-4-9-3zM4 7v11l6 3V10M10 21l10-4V6"],
  box: ["Hình hộp", "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"],
  cone: ["Hình nón", "M12 3 5 18M12 3l7 15M5 18a7 2.5 0 1 0 14 0a7 2.5 0 1 0-14 0"],
  cylinder: ["Hình trụ", "M5 5.5a7 2.5 0 1 0 14 0a7 2.5 0 1 0-14 0M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13"],
  sphere: ["Hình cầu", "M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M3.5 12c0 1.7 3.8 3 8.5 3s8.5-1.3 8.5-3"],
};

type Tool = "point" | "link" | "angle";
const TOOLS: Record<Tool, { name: string; fields: string[] }> = {
  point: { name: "Trung điểm", fields: ["Điểm thứ nhất", "Điểm thứ hai"] },
  link: { name: "Nối hai điểm", fields: ["Từ điểm", "Đến điểm"] },
  angle: { name: "Đánh dấu góc", fields: ["Điểm trên cạnh thứ nhất", "Đỉnh của góc", "Điểm trên cạnh thứ hai"] },
};
const LIMITS = { point: 20, link: 30, angle: 20 };

const freeName = (solid: Solid) =>
  [..."MNPQEFIJKHRTUVXYZ"].find((c) => ![...solid.names, ...solid.points.map((p) => p.name)].includes(c)) ?? "M";

export function SolidDialog(props: DrawingDialogProps) {
  const [restored] = useState(() => (props.initial ? parseSolid(props.initial.drawing) : null));
  const [solid, setSolid] = useState<Solid>(() => restored ?? newSolid());
  const [texts, setTexts] = useState<Partial<Record<Shape, string>>>({});
  const [tool, setTool] = useState<Tool | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [pointName, setPointName] = useState("");
  const [flag, setFlag] = useState(false); // dashed link, or right angle
  const drag = useRef<{ x: number; y: number; turn: number; tilt: number } | null>(null);
  const figure = useRef<SVGSVGElement>(null);
  const form = useDrawingInsert(figure, props, restored && describe(restored), describe(solid));

  const picture = scene(solid);
  const { shape } = solid;
  const text = texts[shape] ?? formatNames(shape, solid.names);
  const namesOk = texts[shape] === undefined || parseNames(shape, text) !== null;
  const set = (patch: Partial<Solid>) => setSolid((s) => ({ ...s, ...patch }));

  const choose = (next: Shape) => {
    if (next === shape) return;
    const typed = texts[next] === undefined ? null : parseNames(next, texts[next]);
    setSolid((s) => prune({ ...s, shape: next, names: typed ?? [...DEFAULT_NAMES[next]] }));
    setTool(null);
  };

  const rename = (value: string) => {
    setTexts((t) => ({ ...t, [shape]: value }));
    const names = parseNames(shape, value);
    if (names) set({ names });
  };

  const start = (next: Tool) => {
    setTool(next);
    setPicked(Array(TOOLS[next].fields.length).fill(""));
    setPointName(freeName(solid));
    setFlag(next === "angle");
  };
  const pick = (ref: string) => setPicked((p) => {
    if (p.includes(ref)) return p.map((r) => (r === ref ? "" : r));
    const free = p.indexOf("");
    return p.map((r, i) => (i === (free < 0 ? p.length - 1 : free) ? ref : r));
  });

  const complete = tool !== null && picked.every(Boolean) && new Set(picked).size === picked.length;
  const straight = tool === "angle" && complete && !isAngle(solid, picked[0], picked[1], picked[2]);
  const canAdd = complete && !straight && (tool !== "point" || parseNames("sphere", pointName) !== null);

  const addPicked = () => {
    const [a, b, c] = picked;
    if (tool === "point") set({ points: [...solid.points, { id: nextPointId(solid), name: parseNames("sphere", pointName)![0], a, b }] });
    else if (tool === "link") set({ links: [...solid.links, { a, b, ...(flag ? { dash: true as const } : {}) }] });
    else set({ angles: [...solid.angles, { a, b, c, ...(flag ? { right: true as const } : {}) }] });
    setTool(null);
  };

  const n = (ref: string) => nameOf(solid, ref);
  const added = [
    ...solid.points.map((p) => ({ key: p.id, text: `${p.name}: trung điểm ${n(p.a)}${n(p.b)}`, remove: () => { setTool(null); setSolid((s) => removePoint(s, p.id)); } })),
    ...solid.links.map((l, i) => ({ key: `l${i}`, text: `Đoạn ${n(l.a)}${n(l.b)}${l.dash ? " (nét đứt)" : ""}`, remove: () => set({ links: solid.links.filter((_, j) => j !== i) }) })),
    ...solid.angles.map((t, i) => ({ key: `a${i}`, text: `Góc ${n(t.a)}${n(t.b)}${n(t.c)}${t.right ? " (vuông)" : ""}`, remove: () => set({ angles: solid.angles.filter((_, j) => j !== i) }) })),
  ];

  const extras: [Show, string, boolean][] = [
    ["height", shape === "sphere" ? "Bán kính" : shape === "cone" ? "Đường cao và bán kính" : "Đường cao", isRound(shape) || (isPyramid(shape) && solid.foot === "center")],
    ["diagonals", shape === "pyramid3" ? "Trung tuyến đáy" : shape === "box" ? "Đường chéo của hộp" : "Hai đường chéo đáy", ["pyramid4", "pyramid3", "box"].includes(shape)],
    ["shade", "Tô nhạt mặt nhìn thấy", true],
  ];
  const sizes: ["a" | "b" | "h", string, boolean][] = [
    ["a", isRound(shape) ? "Đường kính" : shape === "pyramid3" || shape === "prism3" ? "Cạnh đáy" : "Chiều dài đáy", true],
    ["b", "Chiều rộng đáy", hasB(shape)],
    ["h", "Chiều cao", shape !== "sphere"],
  ];
  const range = (label: string, value: number, min: number, max: number, step: number, change: (v: number) => void, shown = String(value).replace(".", ",")) => (
    <label key={label} className="flex min-h-11 flex-col text-sm">
      <span>{label}: {shown}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => change(Number(e.target.value))} />
    </label>
  );

  return (
    <Modal open wide title="Vẽ hình không gian" onClose={form.onClose}>
      <div className="flex flex-col gap-3">
        {props.initial && !restored && <Alert>{BROKEN_SOURCE}</Alert>}
        <div role="toolbar" aria-label="Chọn khối" className="flex flex-wrap gap-1">
          {SHAPES.map((k) => (
            <button key={k} type="button" aria-pressed={k === shape} onClick={() => choose(k)}
              className={`flex min-h-11 cursor-pointer flex-col items-center rounded-lg border px-2 py-1 text-xs ${k === shape ? "border-portal text-portal font-semibold" : "border-border"}`}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={SHAPE_NAMES[k][1]} /></svg>
              {SHAPE_NAMES[k][0]}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="flex flex-col gap-2">
            <div className="relative overflow-hidden rounded-lg border border-border" style={{ background: "#ffffff" }}>
              <svg ref={figure} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block w-full" fill="none" role="img" aria-label={form.alt}>
                <path d={picture.fill} fill="#2457c5" fillOpacity="0.06" />
                <g strokeLinecap="round" strokeLinejoin="round">
                  <path d={picture.dashed} stroke="#55606f" strokeWidth="1.6" strokeDasharray="6 5" />
                  <path d={picture.extraDashed} stroke="#2457c5" strokeWidth="1.6" strokeDasharray="6 5" />
                  <path d={picture.extra} stroke="#2457c5" strokeWidth="1.8" />
                  <path d={picture.solid} stroke="#1a1f29" strokeWidth="2" />
                  <path d={picture.marks} stroke="#2457c5" strokeWidth="1.4" />
                </g>
                {picture.dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.2" fill="#1a1f29" />)}
                <g fill="#1a1f29" fontSize={FONT} fontStyle="italic" fontFamily="Cambria, 'Times New Roman', serif" textAnchor="middle">
                  {picture.labels.map((l, i) => <text key={i} x={l.x} y={l.y}>{l.text}</text>)}
                </g>
              </svg>
              {/* Dragging and picking sit on a layer of their own so that nothing of them reaches the exported picture. */}
              <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="absolute inset-0 h-full w-full cursor-grab touch-none" aria-label="Kéo để xoay hình"
                onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, turn: solid.turn, tilt: solid.tilt }; e.currentTarget.setPointerCapture(e.pointerId); }}
                onPointerMove={(e) => {
                  const from = drag.current;
                  if (!from) return;
                  set({ turn: Math.round(wrapTurn(from.turn - (e.clientX - from.x) * 0.5)), tilt: Math.round(Math.max(0, Math.min(90, from.tilt + (e.clientY - from.y) * 0.3))) });
                }}
                onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
                {tool && picture.points.map((p) => (
                  <circle key={p.ref} cx={p.at[0]} cy={p.at[1]} r="11" className="cursor-pointer" fill="#2457c5" fillOpacity={picked.includes(p.ref) ? 0.5 : 0.15}
                    stroke="#2457c5" onPointerDown={(e) => e.stopPropagation()} onClick={() => pick(p.ref)}><title>{p.name}</title></circle>
                ))}
              </svg>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {range("Xoay ngang", solid.turn, -180, 180, 1, (turn) => set({ turn }), `${Math.round(solid.turn)}°`)}
              {range("Nhìn từ trên", solid.tilt, 0, 90, 1, (tilt) => set({ tilt }), `${Math.round(solid.tilt)}°`)}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <fieldset>
              <legend className="text-sm font-semibold">Kích thước</legend>
              {sizes.filter((s) => s[2]).map(([key, label]) => range(label, solid[key], 0.5, 20, 0.5, (v) => set({ [key]: v })))}
            </fieldset>
            {isPyramid(shape) && (
              <Select label="Chân đường cao" value={solid.foot} onChange={(e) => set({ foot: e.target.value as Solid["foot"] })}>
                <option value="center">Tâm đáy</option>
                <option value="A">Đỉnh A ({solid.names[0]}{solid.names[1]} vuông góc đáy)</option>
              </Select>
            )}
            <Input label="Tên các đỉnh" value={text} onChange={(e) => rename(e.target.value)}
              error={namesOk ? undefined : `Cần đúng ${DEFAULT_NAMES[shape].length} tên, ví dụ ${formatNames(shape, DEFAULT_NAMES[shape])}`} />
            <fieldset className="flex flex-col">
              <legend className="text-sm font-semibold">Vẽ thêm</legend>
              {extras.filter((x) => x[2]).map(([key, label]) => (
                <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-5" checked={solid.show.includes(key)}
                    onChange={() => set({ show: solid.show.includes(key) ? solid.show.filter((s) => s !== key) : [...solid.show, key] })} />
                  {label}
                </label>
              ))}
              <div className="flex flex-wrap gap-1">
                {(Object.keys(TOOLS) as Tool[]).map((k) => (
                  <Button key={k} variant="secondary" aria-pressed={tool === k}
                    disabled={picture.points.length < TOOLS[k].fields.length || { point: solid.points, link: solid.links, angle: solid.angles }[k].length >= LIMITS[k]}
                    onClick={() => start(k)}>{TOOLS[k].name}</Button>
                ))}
              </div>
            </fieldset>
            {tool && (
              <fieldset className="flex flex-col gap-2 rounded-lg border border-portal p-2">
                <legend className="px-1 text-sm font-semibold">{TOOLS[tool].name}</legend>
                <p className="text-xs text-muted">Bấm vào điểm trên hình hoặc chọn dưới đây.</p>
                {TOOLS[tool].fields.map((label, i) => (
                  <Select key={label} label={label} value={picked[i]} onChange={(e) => setPicked(picked.map((r, j) => (j === i ? e.target.value : r)))}>
                    <option value="">Chọn điểm</option>
                    {picture.points.map((p) => <option key={p.ref} value={p.ref}>{p.name}</option>)}
                  </Select>
                ))}
                {tool === "point" ? (
                  <Input label="Tên trung điểm" maxLength={20} value={pointName} onChange={(e) => setPointName(e.target.value)} />
                ) : (
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-5" checked={flag} onChange={(e) => setFlag(e.target.checked)} />
                    {tool === "link" ? "Luôn vẽ nét đứt" : "Góc vuông"}
                  </label>
                )}
                {straight && <p className="text-sm text-danger">Ba điểm thẳng hàng, không tạo thành góc.</p>}
                <div className="flex gap-2">
                  <Button disabled={!canAdd} onClick={addPicked}>Thêm</Button>
                  <Button variant="secondary" onClick={() => setTool(null)}>Thôi</Button>
                </div>
              </fieldset>
            )}
            {added.length > 0 && (
              <ul className="flex flex-col gap-1" aria-label="Đã vẽ thêm">
                {added.map((item) => (
                  <li key={item.key} className="flex items-center justify-between gap-2 text-sm">
                    {item.text}
                    <Button variant="ghost" aria-label={`Xóa ${item.text}`} onClick={item.remove}>Xóa</Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <DrawingFooter form={form} valid={namesOk} submit={() => form.send(toSource(solid), WIDTH, HEIGHT)} />
      </div>
    </Modal>
  );
}
