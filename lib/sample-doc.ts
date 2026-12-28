// The document a first visitor finds open: something to click on and change.
import type { DocNode } from "./doc-nodes.ts";

const t = (text: string, ...marks: string[]): DocNode => ({ type: "text", text, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const m = (latex: string): DocNode => ({ type: "mathInline", attrs: { latex } });
const p = (...content: DocNode[]): DocNode => ({ type: "paragraph", content });
const h = (text: string): DocNode => ({ type: "heading", attrs: { level: 2 }, content: [t(text)] });
const block = (latex: string): DocNode => ({ type: "mathBlock", attrs: { latex } });
const item = (...content: DocNode[]): DocNode => ({ type: "listItem", content: [p(...content)] });
const row = (type: string, ...cells: DocNode[][]): DocNode => ({ type: "tableRow", content: cells.map((content) => ({ type, content: [{ type: "paragraph", attrs: { textAlign: "center" }, content }] })) });

export const SAMPLE_TITLE = "Khảo sát hàm số bậc ba";
export const SAMPLE: DocNode = {
  type: "doc",
  content: [
    { type: "title", attrs: { textAlign: "center" }, content: [t("Khảo sát hàm số bậc ba")] },
    p(t("Đây là tài liệu mẫu. Hãy bấm vào một công thức để sửa, hoặc mở thẻ "), t("Toán học", "bold"), t(" để chèn công thức, đồ thị, hình không gian và bảng biến thiên.")),
    h("1. Đề bài"),
    p(t("Cho hàm số "), m("y=x^{3}-3x+2"), t(". Khảo sát sự biến thiên và tìm các điểm cực trị của đồ thị hàm số.")),
    h("2. Lời giải"),
    p(t("Tập xác định "), m("D=\\mathbb{R}"), t(". Đạo hàm của hàm số:")),
    block("y'=3x^{2}-3=3\\left(x-1\\right)\\left(x+1\\right)"),
    p(t("Do đó "), m("y'=0\\Leftrightarrow x=\\pm 1"), t(". Ta có bảng giá trị:")),
    {
      type: "table",
      content: [
        row("tableHeader", [m("x")], [m("-2")], [m("-1")], [m("0")], [m("1")], [m("2")]),
        row("tableCell", [m("y")], [m("0")], [m("4")], [m("2")], [m("0")], [m("4")]),
      ],
    },
    p(t("Kết luận:")),
    { type: "bulletList", content: [
      item(t("Hàm số đồng biến trên "), m("\\left(-\\infty;-1\\right)"), t(" và "), m("\\left(1;+\\infty\\right)"), t(".")),
      item(t("Điểm cực đại là "), m("\\left(-1;4\\right)"), t(", điểm cực tiểu là "), m("\\left(1;0\\right)"), t(".")),
    ] },
    h("3. Mở rộng"),
    p(t("Diện tích hình phẳng giới hạn bởi đồ thị và trục hoành:")),
    block("S=\\int_{-2}^{1}\\left(x^{3}-3x+2\\right)\\,\\mathrm{d}x=\\frac{27}{4}"),
    { type: "paragraph" },
  ],
};
