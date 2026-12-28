// A plane source drawn on a JSXGraph board. Every text is SVG text, and formulas are our own functions: JSXGraph's
// parser and HTML texts are never given anything a teacher typed.
import { compile } from "@/lib/expression";
import { COLOURS, labelSide, sample, tickStep, type Plane, type View } from "@/lib/plane";

export type Element = { rendNode?: SVGElement; X(): number; Y(): number };
export type Board = {
  create(kind: string, parents: unknown[], attributes?: object): Element;
  removeObject(element: Element): void;
  objectsList: Element[];
  getBoundingBox(): View;
  setBoundingBox(view: View, keepaspectratio: boolean): void;
  zoomIn(): void;
  zoomOut(): void;
  on(event: string, handler: () => void): void;
  canvasWidth: number;
};
type Jxg = { JSXGraph: { initBoard(box: HTMLElement, attributes: object): unknown; freeBoard(board: unknown): void }; Options: Record<string, object> };

const SERIF = "Cambria, 'Times New Roman', serif";
const SANS = "Arial, Helvetica, sans-serif";

export async function loadJxg(): Promise<Jxg> {
  const JXG = (await import("jsxgraph")).default as unknown as Jxg;
  for (const name of ["text", "infobox"]) Object.assign(JXG.Options[name], { display: "internal", parse: false, useMathJax: false, useKatex: false, useASCIIMathML: false });
  return JXG;
}

export function openBoard(JXG: Jxg, box: HTMLElement, view: View, interactive: boolean) {
  box.style.fontFamily = SANS;
  return JXG.JSXGraph.initBoard(box, {
    boundingbox: view,
    keepaspectratio: true,
    axis: false,
    grid: false,
    showCopyright: false,
    showNavigation: false,
    showInfobox: false,
    keyboard: { enabled: false }, // Points are moved by typing in the list, which undo sees.
    pan: { enabled: interactive, needShift: false },
    zoom: { enabled: interactive, needShift: false, wheel: true, min: 0.02, max: 50 },
    resize: { enabled: interactive },
  }) as Board;
}

const number = (v: number) => String(Math.round(v * 1e6) / 1e6).replace(".", ",").replace("-", "−");

/**
 * Creates the elements of the figure. `edit` is absent in the exported picture: nothing is picked or draggable there.
 * Returns the elements that can be dragged, by object id.
 */
export function draw(board: Board, plane: Plane, edit?: { move: boolean; picked: string[] }) {
  const [x0, y1, x1, y0] = board.getBoundingBox();
  const unit = (x1 - x0) / board.canvasWidth; // one pixel
  const still = { fixed: true, highlight: false, withLabel: false, name: "" };
  const hidden = { visible: false, withLabel: false, name: "" };

  const label = (where: () => [number, number], content: string, color: string, size = 17, style: { italic?: boolean; family?: string } = {}, extra: object = {}, free?: [number, number]) => {
    const text = board.create("text", [...(free ?? [() => where()[0], () => where()[1]]), () => content], {
      ...still, fontSize: size, strokeColor: color, highlightStrokeColor: color, anchorX: "middle", anchorY: "middle", ...extra,
    });
    if (text.rendNode) {
      text.rendNode.style.fontFamily = style.family ?? SERIF;
      // A white edge, so that a line through a number or a name does not strike it out.
      text.rendNode.style.paintOrder = "stroke";
      text.rendNode.style.stroke = "#ffffff";
      text.rendNode.style.strokeWidth = "6px";
      text.rendNode.style.strokeLinejoin = "round";
      if (style.italic) text.rendNode.style.fontStyle = "italic";
    }
    return text;
  };
  const line = (from: [number, number], to: [number, number], color: string, width: number, extra: object = {}) =>
    board.create("segment", [from, to], { ...still, strokeColor: color, strokeWidth: width, point1: hidden, point2: hidden, ...extra });

  const step = tickStep(x1 - x0, board.canvasWidth);
  const ticks = (from: number, to: number) =>
    Array.from({ length: Math.max(0, Math.floor(to / step) - Math.ceil(from / step) + 1) }, (_, i) => (Math.ceil(from / step) + i) * step);

  // Under the figure: JSXGraph would paint these segments above the curves.
  if (plane.grid) {
    for (const x of ticks(x0, x1)) line([x, y0], [x, y1], "#e3e6eb", 1, { layer: 1 });
    for (const y of ticks(y0, y1)) line([x0, y], [x1, y], "#e3e6eb", 1, { layer: 1 });
  }
  if (plane.axes) {
    const black = COLOURS.black;
    const note = (x: number, y: number, content: string) => label(() => [x, y], content, COLOURS.gray, 13, { family: SANS });
    const arrow = { layer: 2, lastArrow: { type: 2, size: 6 } };
    const origin = x0 < 0 && x1 > 0 && y0 < 0 && y1 > 0;
    if (y0 < 0 && y1 > 0) {
      line([x0, 0], [x1, 0], black, 1.3, arrow);
      for (const x of ticks(x0 + 12 * unit, x1 - 24 * unit)) {
        if (Math.abs(x) < step / 2) continue;
        line([x, -3 * unit], [x, 3 * unit], black, 1, { layer: 2 });
        note(x, -13 * unit, number(x));
      }
      label(() => [x1 - 9 * unit, 12 * unit], "x", black, 17, { italic: true });
    }
    if (x0 < 0 && x1 > 0) {
      line([0, y0], [0, y1], black, 1.3, arrow);
      for (const y of ticks(y0 + 12 * unit, y1 - 24 * unit)) {
        if (Math.abs(y) < step / 2) continue;
        line([-3 * unit, y], [3 * unit, y], black, 1, { layer: 2 });
        label(() => [8 * unit, y], number(y), COLOURS.gray, 13, { family: SANS }, { anchorX: "left" });
      }
      label(() => [-12 * unit, y1 - 10 * unit], "y", black, 17, { italic: true });
    }
    if (origin) label(() => [-11 * unit, -13 * unit], "O", black, 17, { italic: true });
  }

  const points = new Map<string, Element>();
  const names = new Map<string, () => [number, number]>();
  const movable = new Map<string, Element>();
  const at = (id: string): [number, number] => [points.get(id)!.X(), points.get(id)!.Y()];

  // Points are made first (objects only refer to earlier ones) and painted over lines by JSXGraph's layers.
  for (const o of plane.objects) {
    const color = COLOURS[o.color ?? (o.kind === "graph" ? "blue" : "black")];
    const visible = !o.hidden;
    const look = { ...still, visible, strokeColor: color, highlightStrokeColor: color, strokeWidth: o.kind === "graph" ? 2.2 : 1.8, dash: o.dash ? 2 : 0 };
    const name = (where: () => [number, number], dx = 0, dy = 0) => {
      if (o.label && visible) label(() => [where()[0] + dx * unit, where()[1] + dy * unit], o.label, color, 17, { italic: true });
    };
    switch (o.kind) {
      case "point": {
        const drag = !!edit?.move && visible;
        const point = board.create("point", [o.x, o.y], {
          ...still, visible, fixed: !drag, size: drag ? 4 : 2.5, strokeColor: color, fillColor: color, highlightStrokeColor: color, highlightFillColor: color,
        });
        points.set(o.id, point);
        if (drag) movable.set(o.id, point);
        const where = (): [number, number] => [point.X(), point.Y()];
        names.set(o.id, where);
        const [dx, dy] = labelSide(plane.objects, o);
        name(where, 15 * dx, 15 * dy);
        if (edit?.picked.includes(o.id)) board.create("point", [() => point.X(), () => point.Y()], { ...still, size: 10, fillOpacity: 0.2, strokeColor: "#0b7566", fillColor: "#0b7566" });
        break;
      }
      case "segment":
      case "line": {
        const a = points.get(o.a)!;
        const b = points.get(o.b)!;
        board.create(o.kind, [a, b], look);
        name(() => [(a.X() + b.X()) / 2, (a.Y() + b.Y()) / 2], 0, 13);
        break;
      }
      case "polygon": {
        const corners = o.points.map((id) => points.get(id)!);
        board.create("polygon", corners, {
          ...still, visible, fillColor: color, highlightFillColor: color, fillOpacity: o.fill ? 0.12 : 0, highlightFillOpacity: o.fill ? 0.12 : 0,
          borders: look, hasInnerPoints: false,
        });
        name(() => [corners.reduce((s, p) => s + p.X(), 0) / corners.length, corners.reduce((s, p) => s + p.Y(), 0) / corners.length]);
        break;
      }
      case "circle": {
        const centre = points.get(o.center)!;
        const through = o.through !== undefined ? points.get(o.through)! : null;
        board.create("circle", [centre, through ?? o.radius!], { ...look, fillColor: "none", center: hidden });
        const radius = () => (through ? Math.hypot(through.X() - centre.X(), through.Y() - centre.Y()) : o.radius!);
        name(() => [centre.X() + radius() * Math.SQRT1_2, centre.Y() + radius() * Math.SQRT1_2], 9, 9);
        break;
      }
      case "angle": {
        const [a, b, c] = [points.get(o.a)!, points.get(o.b)!, points.get(o.c)!];
        board.create("nonreflexangle", [a, b, c], {
          ...look, radius: 22 * unit, fillColor: color, fillOpacity: 0.12, highlightFillColor: color, highlightFillOpacity: 0.12, orthoSensitivity: 0.5,
          dot: hidden, pointsquare: hidden,
        });
        const [pa, pb, pc] = [at(o.a), at(o.b), at(o.c)];
        const u = Math.atan2(pa[1] - pb[1], pa[0] - pb[0]);
        const v = Math.atan2(pc[1] - pb[1], pc[0] - pb[0]);
        const turn = Math.atan2(Math.sin(v - u), Math.cos(v - u));
        const text = [o.label, o.show_value ? `${number(Math.round((Math.abs(turn) * 1800) / Math.PI) / 10)}°` : ""].filter(Boolean).join(" = ");
        if (text && visible) label(() => [b.X() + 40 * unit * Math.cos(u + turn / 2), b.Y() + 40 * unit * Math.sin(u + turn / 2)], text, color, 15);
        break;
      }
      case "graph": {
        const from = Math.max(x0, o.from ?? x0);
        const to = Math.min(x1, o.to ?? x1);
        if (from >= to) break;
        const [xs, ys] = sample(compile(o.expr)!, from, to, y0, y1, Math.min(1500, Math.max(300, board.canvasWidth)));
        board.create("curve", [xs, ys], look);
        let last = xs.length - 1;
        while (last >= 0 && !(ys[last] > y0 + 20 * unit && ys[last] < y1 - 20 * unit && xs[last] < x1 - 30 * unit)) last--;
        if (last >= 0) name(() => [xs[last], ys[last]], 10, 12);
        break;
      }
      case "vline":
        board.create("line", [[o.x, 0], [o.x, 1]], { ...look, point1: hidden, point2: hidden });
        name(() => [o.x, y1], 12, -14);
        break;
      case "text": {
        // Fixed numbers let JSXGraph drag it; the content stays a function, which it never parses.
        const drag = !!edit?.move && visible;
        const text = label(() => [o.x, o.y], o.text, color, 16, {}, { visible, fixed: !drag }, drag ? [o.x, o.y] : undefined);
        if (drag) movable.set(o.id, text);
        break;
      }
    }
  }
  return { movable, points: names };
}

/** Draws again on a board that keeps its listeners: what `draw` made last time is removed first. */
export function clear(board: Board, keep: number) {
  for (const element of board.objectsList.slice(keep).reverse()) board.removeObject(element);
}
