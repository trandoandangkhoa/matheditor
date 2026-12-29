"use client";

import { useRef, useState } from "react";
import { errorMessage } from "@/lib/messages";
import {
  basePointRefs, baseRefs, basesOf, describe, describeFoot, describePoint, FONT, footName, formatNames, hasHeight, HEIGHT, inWords, isAngle, isLabel, isPrism, isRound,
  nameOf, newSolid, nextPointId, ownFoot, parseNames, parseSolid, prune, removePoint, scene, SHAPES, DEFAULT_NAMES, topRef, toSource, uses, usualTurn, WIDTH, withShape,
  wrapTurn, type Base, type Foot, type Shape, type Show, type Solid,
} from "@/lib/solid";
import { CASES, caseSolid, LEVELS } from "@/lib/solid-cases";
import { svgToPng } from "@/lib/svg-png";
import { Alert, Button, Input, Modal, Select, Textarea } from "./ui";

export type DrawingDialogProps = {
  initial?: { drawing: unknown; alt: string; caption?: string; width_hint?: number };
  insert: (result: { drawing: object; png: Blob; alt: string; caption?: string; width_hint: number }) => Promise<void>;
  close: () => void;
};

/**
 * What the drawing dialogs share: the description that follows the figure until edited, and "Chèn vào trang".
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
      <Textarea label="Mô tả hình cho người khiếm thị (bắt buộc)" maxLength={500} required value={form.alt}
        onChange={(e) => form.setAlt(e.target.value)} />
      {form.failure && <Alert>{form.failure}</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={form.busy} onClick={form.onClose}>Hủy</Button>
        <Button busy={form.busy} disabled={!valid || !form.alt.trim()} onClick={submit}>Chèn vào trang</Button>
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

const BASE_NAMES: Record<Base, (n: string[]) => string> = {
  equal: () => "Tam giác đều", rightA: ([A]) => `Tam giác vuông tại ${A}`, rightB: ([, B]) => `Tam giác vuông tại ${B}`,
  iso: ([A]) => `Tam giác cân tại ${A}`, scalene: () => "Tam giác thường",
  rect: () => "Hình chữ nhật", square: () => "Hình vuông", rhombus: () => "Hình thoi", parallelogram: () => "Hình bình hành",
  trapAB: ([A, B]) => `Hình thang vuông tại ${A} và ${B}`, trapAD: ([A, , , D]) => `Hình thang vuông tại ${A} và ${D}`,
  trapIso: ([A, B, C, D]) => `Hình thang cân (${A}${D} // ${B}${C})`,
};
/** What the sliders a, b and c measure on each base. */
const SIDE_NAMES: Record<Base, (n: string[]) => [string, string?, string?]> = {
  equal: () => ["Cạnh đáy"], rightA: ([A, B, C]) => [A + B, A + C], rightB: ([A, B, C]) => [B + A, B + C], iso: ([A, B, C]) => [`${A}${B} = ${A}${C}`],
  scalene: ([A, B, C]) => [A + B, A + C], rect: ([A, B, , D]) => [A + B, A + D], square: () => ["Cạnh đáy"], rhombus: () => ["Cạnh đáy"],
  parallelogram: ([A, B, , D]) => [A + B, A + D], trapAB: ([A, B, C, D]) => [A + B, A + D, B + C], trapAD: ([A, B, C, D]) => [A + B, A + D, C + D],
  trapIso: ([A, B, C, D]) => [A + D, "Chiều cao của đáy", B + C],
};
const RATIOS = [-1, 1 / 5, 1 / 4, 1 / 3, 2 / 5, 1 / 2, 3 / 5, 2 / 3, 3 / 4, 4 / 5, 2];

/** Where a point is on line ab, such as "AH = 2/3 AB". */
function Ratio({ label, a, b, name, value, change }: { label: string; a: string; b: string; name: string; value: number; change: (k: number) => void }) {
  const say = (k: number) => (k === 0.5 ? `Trung điểm ${a}${b}` : k === 2 ? `Đối xứng với ${a} qua ${b}` : k === -1 ? `Đối xứng với ${b} qua ${a}` : `${a}${name} = ${inWords(k)} ${a}${b}`);
  const options = RATIOS.some((k) => Math.abs(k - value) < 1e-9) ? RATIOS : [...RATIOS, value].sort((m, n) => m - n);
  return (
    <Select label={label} value={options.findIndex((k) => Math.abs(k - value) < 1e-9)} onChange={(e) => change(options[Number(e.target.value)])}>
      {options.map((k, i) => <option key={k} value={i}>{say(k)}</option>)}
    </Select>
  );
}

const sameFigure = (s: Solid, t: Solid) =>
  (["shape", "base", "a", "b", "c", "angle", "h", "lean", "foot", "names"] as const).every((key) => JSON.stringify(s[key]) === JSON.stringify(t[key]));

type Tool = "point" | "perp" | "link" | "angle";
const TOOLS: Record<Tool, { name: string; fields: string[] }> = {
  point: { name: "Trung điểm, điểm chia", fields: ["Điểm thứ nhất", "Điểm thứ hai"] },
  perp: { name: "Kẻ vuông góc", fields: ["Từ điểm", "Xuống đường thẳng qua", "và"] },
  link: { name: "Nối hai điểm", fields: ["Từ điểm", "Đến điểm"] },
  angle: { name: "Đánh dấu góc", fields: ["Điểm trên cạnh thứ nhất", "Đỉnh của góc", "Điểm trên cạnh thứ hai"] },
};
const LIMITS = { point: 20, perp: 20, link: 30, angle: 20 };

const freeName = (solid: Solid) =>
  [..."MNPQEFIJKHRTUVXYZ"].find((c) => ![...solid.names, ...(ownFoot(solid) ? [footName(solid)] : []), ...solid.points.map((p) => p.name)].includes(c)) ?? "M";

export function SolidDialog(props: DrawingDialogProps) {
  const [restored] = useState(() => (props.initial ? parseSolid(props.initial.drawing) : null));
  const [solid, setSolid] = useState<Solid>(() => restored ?? newSolid());
  const [texts, setTexts] = useState<Partial<Record<Shape, string>>>({});
  const [tool, setTool] = useState<Tool | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [pointName, setPointName] = useState("");
  const [ratio, setRatio] = useState(0.5);
  const [flag, setFlag] = useState(false); // dashed link, or right angle
  const [before, setBefore] = useState<Solid | null>(null); // what a sample took the place of
  const drag = useRef<{ x: number; y: number; turn: number; tilt: number } | null>(null);
  const figure = useRef<SVGSVGElement>(null);
  const form = useDrawingInsert(figure, props, restored && describe(restored), describe(solid));

  const picture = scene(solid);
  const { shape } = solid;
  const text = texts[shape] ?? formatNames(shape, solid.names);
  const namesOk = texts[shape] === undefined || parseNames(shape, text) !== null;
  const set = (patch: Partial<Solid>) => setSolid((s) => ({ ...s, ...patch }));
  const base = baseRefs(shape).map((r) => nameOf(solid, r));
  const sample = CASES.find((c) => sameFigure(caseSolid(c), solid));
  const top = nameOf(solid, topRef(shape));

  const show = (next: Solid) => { setSolid(next); setTexts({}); setTool(null); };
  const openSample = (id: string) => {
    const found = CASES.find((c) => c.id === id);
    if (!found) return;
    // Nothing to go back to when the figure is a sample as it came.
    const added = (s: Solid) => JSON.stringify([s.points, s.links, s.angles]);
    if (!sample || added(caseSolid(sample)) !== added(solid)) setBefore(solid);
    show(caseSolid(found));
  };
  const setBase = (next: Base) => { setTool(null); setSolid((s) => prune({ ...s, base: next, turn: usualTurn(next) })); };
  const setFoot = (value: string) => {
    setTool(null);
    const [a, b] = baseRefs(shape);
    if (value === "upright") set({ lean: false });
    else setSolid((s) => prune({ ...s, lean: isPrism(shape), foot: value === "line" ? { a, b, k: 0.5 } : (value as Foot), footName: undefined }));
  };

  const choose = (next: Shape) => {
    if (next === shape) return;
    const typed = texts[next] === undefined ? null : parseNames(next, texts[next]);
    setSolid((s) => withShape(s, next, typed ?? [...DEFAULT_NAMES[next]]));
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
    setRatio(0.5);
  };
  const pick = (ref: string) => setPicked((p) => {
    if (p.includes(ref)) return p.map((r) => (r === ref ? "" : r));
    const free = p.indexOf("");
    return p.map((r, i) => (i === (free < 0 ? p.length - 1 : free) ? ref : r));
  });

  const complete = tool !== null && picked.every(Boolean) && new Set(picked).size === picked.length;
  const straight = tool === "angle" && complete && !isAngle(solid, picked[0], picked[1], picked[2]);
  const onLine = tool === "perp" && complete && !isAngle(solid, picked[0], picked[1], picked[2]);
  const names = tool === "point" || tool === "perp";
  const canAdd = complete && !straight && !onLine && (!names || parseNames("sphere", pointName) !== null);

  const addPicked = () => {
    const [a, b, c] = picked;
    if (tool === "point") set({ points: [...solid.points, { id: nextPointId(solid), name: parseNames("sphere", pointName)![0], a, b, ...(ratio === 0.5 ? {} : { k: ratio }) }] });
    else if (tool === "perp") {
      const id = nextPointId(solid);
      const next = { ...solid, points: [...solid.points, { id, name: parseNames("sphere", pointName)![0], a: b, b: c, from: a }] };
      const arm = [c, b].find((r) => isAngle(next, a, id, r))!; // the foot may be b or c itself
      setSolid({ ...next, links: [...next.links, { a, b: id }], angles: [...next.angles, { a, b: id, c: arm, right: true as const }] });
    }
    else if (tool === "link") set({ links: [...solid.links, { a, b, ...(flag ? { dash: true as const } : {}) }] });
    else set({ angles: [...solid.angles, { a, b, c, ...(flag ? { right: true as const } : {}) }] });
    setTool(null);
  };

  const n = (ref: string) => nameOf(solid, ref);
  const added = [
    ...solid.points.map((p) => ({ key: p.id, text: p.from ? `${n(p.from)}${p.name} ⊥ ${n(p.a)}${n(p.b)} tại ${p.name}` : `${p.name}: ${describePoint(p.name, n(p.a), n(p.b), p.k)}`, remove: () => { setTool(null); setSolid((s) => removePoint(s, p.id)); } })),
    ...solid.links.map((l, i) => ({ key: `l${i}`, text: `Đoạn ${n(l.a)}${n(l.b)}${l.dash ? " (nét đứt)" : ""}`, remove: () => set({ links: solid.links.filter((_, j) => j !== i) }) })),
    ...solid.angles.map((t, i) => ({ key: `a${i}`, text: `Góc ${n(t.a)}${n(t.b)}${n(t.c)}${t.right ? " (vuông)" : ""}`, remove: () => set({ angles: solid.angles.filter((_, j) => j !== i) }) })),
  ];

  const extras: [Show, string, boolean][] = [
    ["height", shape === "sphere" ? "Bán kính" : shape === "cone" ? "Đường cao và bán kính" : "Đường cao", isRound(shape) || ownFoot(solid)],
    ["right", "Kí hiệu vuông góc ở chân đường cao", hasHeight(solid)],
    ["construct", `Nét dựng xác định ${ownFoot(solid) ? footName(solid) : "chân đường cao"}`, ownFoot(solid)],
    ["diagonals", shape === "pyramid3" ? "Trung tuyến đáy" : shape === "box" ? "Đường chéo của hộp" : "Hai đường chéo đáy", ["pyramid4", "pyramid3", "box"].includes(shape)],
    ["shade", "Tô nhạt mặt nhìn thấy", true],
  ];
  const sides = isRound(shape) ? ["Đường kính"] : SIDE_NAMES[solid.base](base);
  const sizes: ["a" | "b" | "c" | "h", string, boolean][] = [
    ["a", sides[0]!, true], ["b", sides[1] ?? "", uses(solid, "b")], ["c", sides[2] ?? "", uses(solid, "c")],
    ["h", hasHeight(solid) ? `Đường cao ${top}${ownFoot(solid) ? footName(solid) : base["ABCD".indexOf(solid.foot as string)]}` : "Chiều cao", shape !== "sphere"],
  ];
  const line = typeof solid.foot === "object" && hasHeight(solid) ? solid.foot : null;
  const linePoints = line ? basePointRefs(solid) : [];
  const range = (label: string, value: number, min: number, max: number, step: number, change: (v: number) => void, shown = String(Math.round(value * 100) / 100).replace(".", ",")) => (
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

        <div className="flex flex-col gap-2">
          <Select label="Dạng bài thường gặp: xác định đường cao" value={sample?.id ?? ""} onChange={(e) => openSample(e.target.value)}>
            <option value="">{sample ? "Tự vẽ" : "Tự vẽ, hoặc chọn một dạng bài"}</option>
            {LEVELS.map((level) => (
              <optgroup key={level} label={level}>
                {CASES.filter((c) => c.level === level).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            ))}
          </Select>
          {sample && (
            <div className="rounded-lg border border-border p-3 text-sm">
              <p><b>Giả thiết:</b> {sample.given}</p>
              <p className="mt-1"><b>Đường cao:</b> {sample.why}</p>
            </div>
          )}
          {before && <div><Button variant="secondary" onClick={() => { show(before); setBefore(null); }}>Quay lại hình đang vẽ trước đó</Button></div>}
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
            {!isRound(shape) && (
              <Select label="Đáy" value={solid.base} onChange={(e) => setBase(e.target.value as Base)}>
                {basesOf(shape).map((k) => <option key={k} value={k}>{BASE_NAMES[k](base)}</option>)}
              </Select>
            )}
            {!isRound(shape) && (
              <Select label={isPrism(shape) ? `Hình chiếu của ${top} trên đáy` : "Chân đường cao"}
                value={!hasHeight(solid) ? "upright" : line ? "line" : (solid.foot as string)} onChange={(e) => setFoot(e.target.value)}>
                {isPrism(shape) && <option value="upright">Lăng trụ đứng</option>}
                {base.map((name, i) => (i === 0 && isPrism(shape) ? null : <option key={i} value={"ABCD"[i]}>Đỉnh {name} ({top}{name} ⊥ đáy)</option>))}
                <option value="center">{base.length === 3 ? "Trọng tâm tam giác" : "Giao điểm hai đường chéo"}</option>
                {base.length === 3 && <option value="circum">Tâm ngoại tiếp (các cạnh bên bằng nhau)</option>}
                {base.length === 3 && <option value="incenter">Tâm nội tiếp (các mặt bên cùng góc)</option>}
                <option value="line">Trung điểm, điểm chia một đoạn</option>
              </Select>
            )}
            {line && (
              <div className="flex flex-col gap-2 rounded-lg border border-border p-2">
                <div className="grid grid-cols-2 gap-2">
                  {(["a", "b"] as const).map((end) => (
                    <Select key={end} label={end === "a" ? "Từ điểm" : "Đến điểm"} value={line[end]} onChange={(e) => set({ foot: { ...line, [end]: e.target.value } })}>
                      {linePoints.map((r) => <option key={r} value={r} disabled={r === line[end === "a" ? "b" : "a"]}>{nameOf(solid, r)}</option>)}
                    </Select>
                  ))}
                </div>
                <Ratio label="Vị trí" a={nameOf(solid, line.a)} b={nameOf(solid, line.b)} name={footName(solid)} value={line.k} change={(k) => set({ foot: { ...line, k } })} />
              </div>
            )}
            {ownFoot(solid) && (
              <Input label="Tên chân đường cao" maxLength={20} value={solid.footName ?? footName(solid)}
                onChange={(e) => { if (isLabel(e.target.value)) set({ footName: e.target.value }); else if (!e.target.value) set({ footName: undefined }); }} />
            )}
            {hasHeight(solid) && <p className="text-sm text-muted">{describeFoot(solid)}.</p>}
            <fieldset>
              <legend className="text-sm font-semibold">Kích thước</legend>
              {sizes.filter((s) => s[2]).map(([key, label]) => range(label, solid[key], 0.5, 20, 0.5, (v) => set({ [key]: v })))}
              {uses(solid, "angle") && range(`Góc ${base[0]}`, solid.angle, 20, 160, 1, (angle) => set({ angle }), `${String(Math.round(solid.angle * 10) / 10).replace(".", ",")}°`)}
            </fieldset>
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
                    disabled={picture.points.length < TOOLS[k].fields.length || { point: solid.points, perp: solid.points, link: solid.links, angle: solid.angles }[k].length >= LIMITS[k]
                      || (k === "perp" && (solid.links.length >= LIMITS.link || solid.angles.length >= LIMITS.angle))}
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
                {tool === "point" && picked.every(Boolean) && (
                  <Ratio label="Vị trí" a={n(picked[0])} b={n(picked[1])} name={pointName || "M"} value={ratio} change={setRatio} />
                )}
                {names ? (
                  <Input label={tool === "perp" ? "Tên chân đường vuông góc" : "Tên điểm"} maxLength={20} value={pointName} onChange={(e) => setPointName(e.target.value)} />
                ) : (
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-5" checked={flag} onChange={(e) => setFlag(e.target.checked)} />
                    {tool === "link" ? "Luôn vẽ nét đứt" : "Góc vuông"}
                  </label>
                )}
                {onLine && <p className="text-sm text-danger">Điểm này nằm trên đường thẳng đã chọn.</p>}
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
