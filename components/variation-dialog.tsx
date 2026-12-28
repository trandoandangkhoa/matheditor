"use client";

import { Fragment, useRef, useState } from "react";
import {
  addStop, arrowPath, contradictions, derivative, describe, flip, FONT, HEIGHT, isComplete, layout, parseVariation,
  removeStop, SAMPLES, setStop, shown, toSource, type At, type Variation,
} from "@/lib/variation";
import { isLabel } from "@/lib/solid";
import { BROKEN_SOURCE, DrawingFooter, useDrawingInsert, type DrawingDialogProps } from "./solid-dialog";
import { Alert, Button, Input, Modal, Select } from "./ui";

const italic = (text: string) => (/^\p{L}/u.test(text) ? "italic" : "normal");

export function VariationDialog(props: DrawingDialogProps) {
  const [restored] = useState(() => (props.initial ? parseVariation(props.initial.drawing) : null));
  const [table, setTable] = useState<Variation>(() => restored ?? SAMPLES[0].make());
  const [sample, setSample] = useState(restored ? "" : SAMPLES[0].id);
  const figure = useRef<SVGSVGElement>(null);
  const form = useDrawingInsert(figure, props, restored && describe(restored), describe(table));

  const picture = layout(table);
  const { stops, signs } = table;
  const change = (next: Variation) => { setTable(next); setSample(""); };
  const bad = (value: string) => (isLabel(value) ? undefined : value ? "Tối đa 20 ký tự, không dùng < > & \\ \" `" : "Chưa nhập");
  const text = (x: number, y: number, value: string, key?: React.Key) => (
    <text key={key} x={x} y={y} fontStyle={italic(value)}>{value}</text>
  );
  const middle = (i: number) => (picture.xs[i] + picture.xs[i + 1]) / 2;

  return (
    <Modal open wide title="Bảng biến thiên" onClose={form.onClose}>
      <div className="flex flex-col gap-3">
        {props.initial && !restored && <Alert>{BROKEN_SOURCE}</Alert>}
        <div role="group" aria-label="Mẫu có sẵn" className="flex flex-wrap gap-2">
          {SAMPLES.map((s) => (
            <Button key={s.id} variant="secondary" aria-pressed={sample === s.id} className={sample === s.id ? "border-portal text-portal" : ""}
              onClick={() => { setTable(s.make()); setSample(s.id); }}>{s.name}</Button>
          ))}
        </div>

        <div className="overflow-x-auto rounded-lg border border-border" style={{ background: "#ffffff" }}>
          <div className="relative mx-auto" style={{ width: picture.width, height: HEIGHT }}>
            <svg ref={figure} width={picture.width} height={HEIGHT} viewBox={`0 0 ${picture.width} ${HEIGHT}`} fill="none"
              role="img" aria-label={form.alt} className="block max-w-none">
              <path d={`M0 60H${picture.width}M0 120H${picture.width}M${picture.column} 0V${HEIGHT}${picture.bars}`} stroke="#1a1f29" strokeWidth="1.5" />
              <path d={picture.arrows.map(arrowPath).join("")} stroke="#2457c5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <g fill="#1a1f29" fontSize={FONT} fontFamily="Cambria, 'Times New Roman', serif" textAnchor="middle">
                {text(picture.column / 2, 38, table.variable)}
                {text(picture.column / 2, 98, derivative(table.function))}
                {text(picture.column / 2, 228, table.function)}
                {stops.map((s, i) => text(picture.xs[i], 38, shown(s.x), `x${i}`))}
                {stops.map((s, i) => s.at === "zero" && text(picture.xs[i], 98, "0", `z${i}`))}
                {signs.map((s, i) => text(middle(i), 98, shown(s), `s${i}`))}
                {picture.values.map((v, i) => text(v.x, v.y + 7, v.text, `v${i}`))}
              </g>
            </svg>
            {signs.map((s, i) => (
              <button key={i} type="button" onClick={() => change(flip(table, i))}
                aria-label={`Dấu của đạo hàm trên khoảng ${i + 1}: ${s === "+" ? "dương" : "âm"}, bấm để đổi`}
                className="absolute size-11 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-lg border border-dashed"
                style={{ left: middle(i), top: 91, borderColor: "#2457c5" }} />
            ))}
          </div>
        </div>
        <p className="text-sm text-muted">Bấm dấu + hoặc − để đổi. Mũi tên tự vẽ theo dấu.</p>
        {contradictions(table).length > 0 && (
          <ul role="status" className="text-sm text-warning">
            {contradictions(table).map((w) => <li key={w}>⚠ {w}</li>)}
          </ul>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Input label="Tên biến" maxLength={20} value={table.variable} error={bad(table.variable)} onChange={(e) => change({ ...table, variable: e.target.value })} />
          <Input label="Tên hàm số" maxLength={20} value={table.function} error={bad(table.function)} onChange={(e) => change({ ...table, function: e.target.value })} />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold">Các mốc</legend>
          {stops.map((s, i) => (
            <Fragment key={i}>
              <div role="group" aria-label={`Mốc ${i + 1}`} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
                <Input label="Giá trị x" maxLength={20} value={s.x} error={bad(s.x)} onChange={(e) => change(setStop(table, i, { x: e.target.value }))} />
                <Select label="Đạo hàm tại đó" value={s.at} onChange={(e) => change(setStop(table, i, { at: e.target.value as At }))}>
                  <option value="none">Để trống</option>
                  <option value="zero">Bằng 0</option>
                  {i > 0 && i < stops.length - 1 && <option value="undefined">Không xác định</option>}
                </Select>
                <Input label={s.at === "undefined" ? "Giới hạn trái" : "Giá trị y"} maxLength={20} value={s.y} error={bad(s.y)}
                  onChange={(e) => change(setStop(table, i, { y: e.target.value }))} />
                {s.at === "undefined" ? (
                  <Input label="Giới hạn phải" maxLength={20} value={s.y2 ?? ""} error={bad(s.y2 ?? "")}
                    onChange={(e) => change(setStop(table, i, { y2: e.target.value }))} />
                ) : <span className="hidden sm:block" />}
                <Button variant="ghost" aria-label={`Xóa mốc ${i + 1}`} disabled={stops.length <= 2} onClick={() => change(removeStop(table, i))}>Xóa</Button>
              </div>
              {i < stops.length - 1 && stops.length < 8 && (
                <Button variant="ghost" className="self-start" aria-label={`Thêm mốc giữa mốc ${i + 1} và mốc ${i + 2}`}
                  onClick={() => change(addStop(table, i))}>+ Thêm mốc ở đây</Button>
              )}
            </Fragment>
          ))}
        </fieldset>
        <DrawingFooter form={form} valid={isComplete(table)} submit={() => form.send(toSource(table), picture.width, HEIGHT)} />
      </div>
    </Modal>
  );
}
