// Word files made by hand, the ways teachers write them, each with what must be read from it. word-samples.test.ts
// checks them; the trial site offers them for download. Not part of the app itself.
import { zip } from "./docx.ts";
import { toOmml } from "./omml.ts";

export type Sample = {
  file: string; title: string; about: string; body: string; parts?: [string, string | Uint8Array][]; numbering?: string;
  /** One line for each question: "number TYPE answer | text | options or statements | solution". */
  want: string[];
  /** Words that must stand in the notes about the file; none means that there are no notes. */
  notes?: string[];
};

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// Text of Word: tabs and line breaks inside a run, properties before it.
const r = (text: string, props = "") => `<w:r>${props && `<w:rPr>${props}</w:rPr>`}${text.split(/([\t\n])/).map((t) => (t === "\t" ? "<w:tab/>" : t === "\n" ? "<w:br/>" : t && `<w:t xml:space="preserve">${esc(t)}</w:t>`)).join("")}</w:r>`;
const inner = (runs: string[]) => runs.map((x) => (x.startsWith("<") ? x : r(x))).join("");
const p = (...runs: string[]) => `<w:p>${inner(runs)}</w:p>`;
const styled = (props: string, ...runs: string[]) => `<w:p><w:pPr>${props}</w:pPr>${inner(runs)}</w:p>`;
const table = (...rows: string[][]) => `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join("")}</w:tblBorders></w:tblPr><w:tblGrid>${rows[0].map(() => '<w:gridCol w:w="1500"/>').join("")}</w:tblGrid>${rows.map((row) => `<w:tr>${row.map((c) => `<w:tc><w:tcPr><w:tcW w:w="1500" w:type="dxa"/></w:tcPr>${c.startsWith("<w:p") ? c : p(c)}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;
const B = "<w:b/>", I = "<w:i/>", U = '<w:u w:val="single"/>', RED = '<w:color w:val="FF0000"/>', YELLOW = '<w:highlight w:val="yellow"/>';
const b = (text: string) => r(text, B);

const m = (latex: string) => `<m:oMath>${toOmml(latex, false)!.omml}</m:oMath>`;
/** A formula the way Word itself writes it: fonts and control properties everywhere. */
const word = (body: string) => `<m:oMath>${body}</m:oMath>`;
const FONT = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>';
const CTRL = `<m:ctrlPr><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/><w:i/></w:rPr></m:ctrlPr>`;
const t = (text: string) => `<m:r>${FONT}<m:t xml:space="preserve">${esc(text)}</m:t></m:r>`;
const e = (...x: string[]) => `<m:e>${x.join("")}</m:e>`;

/** A flat picture, as PNG. */
async function png(width: number, height: number, rgb: [number, number, number]) {
  const rows = new Uint8Array(height * (1 + width * 3)).map((_, i) => (i % (1 + width * 3) ? rgb[((i % (1 + width * 3)) - 1) % 3] : 0));
  const packed = new Uint8Array(await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const crc = (bytes: Uint8Array) => {
    let c = ~0;
    for (const x of bytes) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const chunk = (name: string, data: Iterable<number>) => {
    const all = Uint8Array.from([...new TextEncoder().encode(name), ...data]);
    return [...u32(all.length - 4), ...all, ...u32(crc(all))];
  };
  return Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...chunk("IHDR", [...u32(width), ...u32(height), 8, 2, 0, 0, 0]), ...chunk("IDAT", packed), ...chunk("IEND", [])]);
}

// MathType's own format, MTEF 5, one record at a time.
type Bytes = number[];
const ch = (c: string, face = 3, marks: Bytes = []): Bytes => [2, marks.length ? 1 : 0, 128 + face, c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8, ...(marks.length ? [...marks.flatMap((k) => [6, 0, k]), 0] : [])];
const line = (...x: Bytes[]): Bytes => [1, 0, ...x.flat(), 0];
const NONE: Bytes = [1, 1];
const frame = (selector: number, how: number, ...slots: Bytes[]): Bytes => [3, 0, selector, ...(how > 127 ? [(how & 127) | 128, how >> 7] : [how]), 0, ...slots.flat(), 0];
/** Letters are variables, digits numbers, the rest signs. */
const s = (text: string): Bytes => [...text].flatMap((c) => ch(c, /\d/.test(c) ? 8 : /[A-Za-z]/.test(c) ? 3 : /[α-ω]/.test(c) ? 4 : 6));
const fn = (text: string): Bytes => [...text].flatMap((c) => ch(c, 2));
const words = (text: string): Bytes => [...text].flatMap((c) => ch(c, 1));
const over = (a: Bytes, c: Bytes) => frame(11, 0, line(a), line(c));
const root = (a: Bytes, n?: Bytes) => frame(10, n ? 1 : 0, line(a), n ? line(n) : NONE);
const up = (a: Bytes) => frame(28, 0, NONE, line(a));
const down = (a: Bytes) => frame(27, 0, line(a), NONE);
const fence = (open: string, close: string, a: Bytes) => frame({ "(": 1, "{": 2, "[": 3, "|": 4 }[open]!, close ? 3 : 1, line(a), ch(open, 22), ...(close ? [ch(close, 22)] : []));
const big = (sign: string, selector: number, how: number, a: Bytes, low: Bytes, high: Bytes) => frame(selector, how, line(a), low.length ? line(low) : NONE, high.length ? line(high) : NONE, ch(sign, 22));
const pile = (...lines: Bytes[]): Bytes => [4, 0, 1, 0, ...lines.flatMap((l) => line(l)), 0];
const matrix = (rows: number, columns: number, ...cells: string[]): Bytes => [5, 0, 0, 2, 0, rows, columns, ...Array(Math.ceil((rows + 1) / 4)).fill(0), ...Array(Math.ceil((columns + 1) / 4)).fill(0), ...cells.flatMap((c) => line(s(c))), 0];

/** What a formula in MathType is and the LaTeX it must become. */
export const MATHTYPE: [string, Bytes, string][] = [
  ["nghiệm bậc hai", [...s("x="), ...over([...s("−b±"), ...root([...s("b"), ...up(s("2")), ...s("−4ac")])], s("2a"))], "x=\\frac{-b\\pm \\sqrt{b^{2}-4ac}}{2a}"],
  ["căn bậc ba", root(s("x+1"), s("3")), "\\sqrt[3]{x+1}"],
  ["tích phân", [...big("∫", 15, 0x31, over(s("1"), s("x")), s("1"), fn("e")), ...fn("d"), ...s("x")], "\\int_{1}^{\\mathrm{e}}\\frac{1}{x}\\mathrm{d}x"],
  ["tổng", big("∑", 16, 0x70, [...s("k"), ...up(s("2"))], s("k=1"), s("n")), "\\sum_{k=1}^{n}k^{2}"],
  ["giới hạn", [...frame(23, 0x10, line(fn("lim")), line(s("x→0")), NONE), ...over([...fn("sin"), ...s("x")], s("x"))], "\\lim_{x\\to 0}\\frac{\\sin x}{x}"],
  ["hệ phương trình", frame(2, 1, line(pile(s("x+y=3"), s("x−y=1"))), ch("{", 22)), "\\begin{cases}x+y=3\\\\x-y=1\\end{cases}"],
  ["ma trận", fence("(", ")", matrix(2, 2, "1", "2", "3", "4")), "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}"],
  ["véctơ", [...frame(31, 2, line(s("AB")), ch("→", 22)), ...s("="), ...ch("u", 3, [11])], "\\overrightarrow{AB}=\\vec{u}"],
  ["giá trị tuyệt đối", [...fence("|", "|", s("x−1")), ...s("≤2")], "|x-1|\\le 2"],
  ["logarit", [...fn("log"), ...down(s("2")), ...fence("(", ")", s("x+1")), ...s("=3")], "\\log_{2}(x+1)=3"],
  ["góc và độ", [...frame(33, 0, line(s("ABC")), ch("^", 22)), ...s("=60"), ...up(s("∘"))], "\\widehat{ABC}=60^{\\circ}"],
  ["tập hợp", [...s("x∈"), ...ch("\uf091", 11), ...frame(6, 0, NONE).slice(0, 0), ...s("∖"), ...fence("{", "}", s("0"))], "x\\in \\mathbb{R}\\setminus \\{0\\}"],
  ["số thập phân", [...ch("0", 8), ...ch(",", 3), ...ch("2", 8), ...ch("5", 8)], "0{,}25"],
  ["chữ trong công thức", [...s("y=2 "), ...words("khi "), ...s("x>0")], "y=2\\text{khi}\\ x>0"],
];

/** An OLE file of 512-byte sectors with one stream, long enough not to be a "short" one. */
function ole(mtef: Bytes): Uint8Array {
  const data = new Uint8Array(4096);
  const top = new DataView(data.buffer);
  top.setUint16(0, 28, true);
  top.setUint32(2, 0x00020000, true);
  top.setUint32(8, mtef.length, true);
  data.set(mtef, 28);
  const out = new Uint8Array(512 * 11);
  const view = new DataView(out.buffer);
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  for (const [at, value] of [[24, 0x3e], [26, 3], [28, 0xfffe], [30, 9], [32, 6]]) view.setUint16(at, value, true);
  for (const [at, value] of [[44, 1], [48, 1], [56, 4096], [60, 0xfffffffe], [68, 0xfffffffe], [76, 0]]) view.setUint32(at, value, true);
  for (let i = 1; i < 109; i++) view.setUint32(76 + 4 * i, 0xffffffff, true);
  // The table: itself, the directory, then eight sectors in a chain.
  for (let i = 0; i < 128; i++) view.setUint32(512 + 4 * i, i === 0 ? 0xfffffffd : i === 1 || i === 9 ? 0xfffffffe : i < 9 ? i + 1 : 0xffffffff, true);
  const entry = (n: number, name: string, type: number, child: number, first: number, size: number) => {
    const at = 1024 + 128 * n;
    [...name].forEach((c, i) => view.setUint16(at + 2 * i, c.charCodeAt(0), true));
    view.setUint16(at + 64, 2 * name.length + 2, true);
    out.set([type, 1], at + 66);
    for (const [k, v] of [[68, 0xffffffff], [72, 0xffffffff], [76, child], [116, first], [120, size]]) view.setUint32(at + k, v, true);
  };
  entry(0, "Root Entry", 5, 1, 0xfffffffe, 0);
  // MathType's own class, by which Word starts it.
  out.set([0x03, 0xce, 0x02, 0, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46], 1024 + 80);
  entry(1, "Equation Native", 2, 0xffffffff, 2, 4096);
  out.set(data, 512 * 3);
  return out;
}
const MTEF = [5, 1, 0, 7, 0, ...new TextEncoder().encode("DSMT7\0"), 0];
const object = (id: string, program = "Equation.DSMT4") => `<w:r><w:object w:dxaOrig="800" w:dyaOrig="400"><v:shape id="s${id}" style="width:40pt;height:20pt" o:ole=""><v:imagedata r:id="shown" o:title=""/></v:shape><o:OLEObject Type="Embed" ProgID="${program}" ShapeID="s${id}" DrawAspect="Content" ObjectID="_${id}" r:id="${id}"/></w:object></w:r>`;

const extent = (cx: number, cy: number) => `<wp:extent cx="${cx * 9525}" cy="${cy * 9525}"/>`;
let drawn = 0;
const graphic = (id: string, cx: number, cy: number, crop = "") => `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name=""/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/>${crop}<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx * 9525}" cy="${cy * 9525}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
const about = (alt: string) => `<wp:docPr id="${++drawn}" name="Hình ${drawn}"${alt && ` descr="${alt}"`}/>`;
const picture = (id: string, cx: number, cy: number, alt = "", crop = "") => `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">${extent(cx, cy)}${about(alt)}${graphic(id, cx, cy, crop)}</wp:inline></w:drawing></w:r>`;
const floating = (id: string, cx: number, cy: number) => `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>${extent(cx, cy)}<wp:wrapNone/>${about("")}<wp:cNvGraphicFramePr/>${graphic(id, cx, cy)}</wp:anchor></w:drawing></w:r>`;
const shape = (text = "") => `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">${extent(100, 60)}${about("")}<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="952500" cy="571500"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></wps:spPr>${text && `<wps:txbx><w:txbxContent>${p(text)}</w:txbxContent></wps:txbx>`}<wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></mc:Choice><mc:Fallback><w:t></w:t></mc:Fallback></mc:AlternateContent></w:r>`;
const field = (code: string, shown = "") => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve">${esc(code)}</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${shown && r(shown)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;

const relation = (id: string, kind: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}" Target="${target}"/>`;
const item = (level: number, ...runs: string[]) => styled(`<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="5"/></w:numPr>`, ...runs);
const abstract = (id: number, ...levels: [string, string][]) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="multilevel"/>${levels.map(([format, text], i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/></w:lvl>`).join("")}</w:abstractNum>`;

const four = (...o: string[]) => p(...o.flatMap((x, i) => [...(i ? ["\t"] : []), b(`${"ABCD"[i]}. `), x]));

export async function wordSamples(): Promise<Sample[]> {
  const blue = await png(200, 100, [10, 90, 200]);
  const shown = await png(40, 20, [220, 220, 220]);
  const wmf = Uint8Array.from([0xd7, 0xcd, 0xc6, 0x9a, 0, 0, 0, 0, 0, 0, 10, 0, 10, 0, 96, 0, 0, 0, 0, 0, 0, 0, 1, 0, 9, 0, 0, 3]);
  const formulas = MATHTYPE.map(([, bytes], i): [string, Uint8Array] => [`word/embeddings/oleObject${i + 1}.bin`, ole([...MTEF, ...line(bytes), 0])]);
  const old = ole([3, 1, 1, 3, 0, 1, 3, 14, 0, 0, 1, 0x02, 131, 97, 0, 0, 1, 0x02, 131, 98, 0, 0, 0, 0, 0]);

  return [
    {
      file: "01-trac-nghiem-cach-trinh-bay.docx", title: "Trắc nghiệm: nhiều cách trình bày", about: "Phương án một dòng, hai dòng, mỗi dòng một ý, trong bảng; đáp án gạch chân, tô màu, tô nền, ghi chữ.",
      body: [
        p(b("SỞ GD&ĐT THỬ NGHIỆM")), p("Họ và tên: ……………… Số báo danh: ………"),
        p(b("Câu 1: "), "Giá trị của ", m("2^{3}"), " là"), p(b("A. "), "6\t", r("B. ", B + U), "8\t", b("C. "), "9\t", b("D. "), "5"),
        p(b("Câu 2. "), "Số nào là số nguyên tố?"), p("A. 4\tB. 6"), p(r("C. 7", RED), "\tD. 9"),
        p(b("Câu 3. "), "Đường thẳng đi qua điểm B. Khẳng định nào đúng?"), p("A. Song song"), p("B. Vuông góc"), p("C. Trùng nhau"), p(r("D. Cắt nhau", YELLOW)),
        p(b("Câu 4 (0,5 điểm). "), "Chọn số lẻ"), table(["A. 2", "B. 4"], ["C. 5", "D. 6"]), p("Đáp án: C"),
        p(b("CÂU 5: "), "Viết liền trong một dòng A. 1 B. 2 C. 3 D. 4"), p("Chọn đáp án B"),
        p(b("Câu 6 [TH]. "), "Câu có mức độ trong ngoặc"), four("một", "hai", "ba", "bốn"), p("=> Chọn A."),
        p(b("Câu 7 (NB): "), "Dấu ngoặc sau chữ cái"), p("A) một\tB) hai\tC) ba\tD) bốn"), p(b("Đáp án D")),
        p(b("Câu 08. "), "Phương án có hai đáp án đúng"), p(r("A. ", U), "2\t", r("B. ", U), "4\tC. 5\tD. 7"),
        p(b("Câu 9/ "), "Phương án viết A/ B/"), p("A/ một\tB/ hai\tC/ ba\tD/ bốn"), p("Đáp án: C"),
      ].join(""),
      want: [
        "1 SINGLE_CHOICE B | Giá trị của $2^{3}$ là | 6 / 8 / 9 / 5", "2 SINGLE_CHOICE C | Số nào là số nguyên tố? | 4 / 6 / 7 / 9", "3 SINGLE_CHOICE D | Đường thẳng đi qua điểm B. Khẳng định nào đúng? | Song song / Vuông góc / Trùng nhau / Cắt nhau",
        "4 SINGLE_CHOICE C | Chọn số lẻ | 2 / 4 / 5 / 6", "5 SINGLE_CHOICE B | Viết liền trong một dòng | 1 / 2 / 3 / 4", "6 SINGLE_CHOICE A | Câu có mức độ trong ngoặc | một / hai / ba / bốn",
        "7 SINGLE_CHOICE D | Dấu ngoặc sau chữ cái | một / hai / ba / bốn", "8 MULTIPLE_CHOICE AB | Phương án có hai đáp án đúng | 2 / 4 / 5 / 7", "9 SINGLE_CHOICE C | Phương án viết A/ B/ | một / hai / ba / bốn",
      ],
    },
    {
      file: "02-de-2025-ba-phan.docx", title: "Đề cấu trúc 2025: ba phần", about: "Trắc nghiệm, đúng sai, trả lời ngắn; số câu bắt đầu lại ở mỗi phần; bảng đáp án ở cuối.",
      body: [
        p(b("PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.")), p("Thí sinh trả lời từ câu 1 đến câu 2. Mỗi câu hỏi thí sinh chỉ chọn một phương án."),
        p(b("Câu 1. "), "Nguyên hàm của ", m("f(x)=2x"), " là"), four("$x^{2}+C$", "$2+C$", "$x+C$", "$2x^{2}+C$"),
        p(b("Câu 2. "), "Cấp số cộng có ", m("u_{1}=1,d=2"), ". Tính ", m("u_{3}")), four("3", "5", "7", "9"),
        p(b("PHẦN II. Câu trắc nghiệm đúng sai.")), p("Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai."),
        p(b("Câu 1. "), "Cho hàm số ", m("y=x^{3}-3x")), p(b("a) "), "Hàm số có hai cực trị."), p(b("b) "), "Hàm số đồng biến trên ", m("\\mathbb{R}"), "."), p(b("c) "), "Đồ thị đi qua gốc tọa độ."), p(b("d) "), m("y(2)=3"), "."),
        p(b("PHẦN III. Câu trắc nghiệm trả lời ngắn.")), p(b("Câu 1. "), "Tính ", m("\\int_{0}^{1}(2x+2)\\,\\mathrm{d}x")), p(b("Câu 2. "), "Một vật rơi 2,5 giây. Hỏi quãng đường?"),
        p("---------- HẾT ----------"), p("- Thí sinh không được sử dụng tài liệu."),
        p(b("ĐÁP ÁN")), p("PHẦN I"), table(["Câu", "1", "2"], ["Chọn", "A", "B"]), p("PHẦN II"), table(["Câu 1", "a) Đ", "b) S", "c) Đ", "d) S"]), p("PHẦN III"), table(["Câu", "1", "2"], ["Đáp án", "3", "30,6"]),
      ].join(""),
      want: [
        "1 SINGLE_CHOICE A | Nguyên hàm của $f(x)=2x$ là | $x^{2}+C$ / $2+C$ / $x+C$ / $2x^{2}+C$", "2 SINGLE_CHOICE B | Cấp số cộng có $u_{1}=1,d=2$. Tính $u_{3}$ | 3 / 5 / 7 / 9",
        "1 TRUE_FALSE ĐSĐS | Cho hàm số $y=x^{3}-3x$ | Hàm số có hai cực trị. / Hàm số đồng biến trên $\\mathbb{R}$. / Đồ thị đi qua gốc tọa độ. / $y(2)=3$.",
        "1 SHORT_ANSWER 3 | Tính $\\int_{0}^{1}(2x+2)\\,\\mathrm{d}x$ |", "2 SHORT_ANSWER 30,6 | Một vật rơi 2,5 giây. Hỏi quãng đường? |",
      ],
    },
    {
      file: "03-mathtype.docx", title: "Công thức MathType và Equation 3.0", about: "14 công thức MathType nhúng, một công thức Equation Editor 3.0 và một đối tượng hỏng.",
      body: [
        ...MATHTYPE.map(([name], i) => p(b(`Câu ${i + 1}. `), `Xét ${name}: `, object(`f${i + 1}`), " nhé")),
        p(b(`Câu ${MATHTYPE.length + 1}. `), "Equation 3.0: ", object("old", "Equation.3")), p(b(`Câu ${MATHTYPE.length + 2}. `), "Đối tượng hỏng: ", object("bad")),
      ].join(""),
      parts: [...formulas, ["word/embeddings/old.bin", old], ["word/embeddings/bad.bin", new Uint8Array(700)], ["word/media/shown.png", shown],
        ["rels", MATHTYPE.map((_, i) => relation(`f${i + 1}`, "oleObject", `embeddings/oleObject${i + 1}.bin`)).join("") + relation("old", "oleObject", "embeddings/old.bin") + relation("bad", "oleObject", "embeddings/bad.bin") + relation("shown", "image", "media/shown.png")]],
      want: [...MATHTYPE.map(([name, , latex], i) => `${i + 1} ESSAY | Xét ${name}: $${latex}$ nhé |`), `${MATHTYPE.length + 1} ESSAY | Equation 3.0: $\\frac{a}{b}$ |`, `${MATHTYPE.length + 2} ESSAY | Đối tượng hỏng: [công thức MathType] |`],
      notes: ["1 công thức MathType không đọc được"],
    },
    {
      file: "04-cong-thuc-word.docx", title: "Công thức của Word (OMML)", about: "Công thức gõ bằng Equation trong Word: phân số, căn, tích phân, hệ, ma trận, giới hạn, mũ trước…",
      body: ([
        `<m:f><m:fPr>${CTRL}</m:fPr><m:num>${t("a+b")}</m:num><m:den>${t("2")}</m:den></m:f>`,
        `<m:f><m:fPr><m:type m:val="lin"/>${CTRL}</m:fPr><m:num>${t("a")}</m:num><m:den>${t("b")}</m:den></m:f>`,
        `<m:rad><m:radPr><m:degHide m:val="1"/>${CTRL}</m:radPr><m:deg/>${e(t("x"))}</m:rad>${t("+")}<m:rad><m:radPr>${CTRL}</m:radPr><m:deg>${t("3")}</m:deg>${e(t("y"))}</m:rad>`,
        `<m:nary><m:naryPr><m:limLoc m:val="subSup"/>${CTRL}</m:naryPr><m:sub>${t("0")}</m:sub><m:sup>${t("1")}</m:sup>${e(`<m:sSup><m:sSupPr>${CTRL}</m:sSupPr>${e(t("x"))}<m:sup>${t("2")}</m:sup></m:sSup>`, t("dx"))}</m:nary>`,
        `<m:nary><m:naryPr><m:chr m:val="∑"/><m:limLoc m:val="undOvr"/>${CTRL}</m:naryPr><m:sub>${t("k=1")}</m:sub><m:sup>${t("n")}</m:sup>${e(t("k"))}</m:nary>`,
        `<m:d><m:dPr><m:begChr m:val="{"/><m:endChr m:val=""/>${CTRL}</m:dPr>${e(`<m:eqArr><m:eqArrPr>${CTRL}</m:eqArrPr>${e(t("x+y=2"))}${e(t("x-y=0"))}</m:eqArr>`)}</m:d>`,
        `<m:d><m:dPr>${CTRL}</m:dPr>${e(`<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="2"/><m:mcJc m:val="center"/></m:mcPr></m:mc></m:mcs>${CTRL}</m:mPr><m:mr>${e(t("1"))}${e(t("0"))}</m:mr><m:mr>${e(t("0"))}${e(t("1"))}</m:mr></m:m>`)}</m:d>`,
        `<m:func><m:funcPr>${CTRL}</m:funcPr><m:fName><m:limLow><m:limLowPr>${CTRL}</m:limLowPr>${e(`<m:r><m:rPr><m:sty m:val="p"/></m:rPr>${FONT}<m:t>lim</m:t></m:r>`)}<m:lim>${t("x→+∞")}</m:lim></m:limLow></m:fName>${e(t("f"))}</m:func>`,
        `<m:acc><m:accPr><m:chr m:val="⃗"/>${CTRL}</m:accPr>${e(t("u"))}</m:acc>${t("⋅")}<m:bar><m:barPr><m:pos m:val="top"/>${CTRL}</m:barPr>${e(t("z"))}</m:bar>`,
        `<m:sPre><m:sPrePr>${CTRL}</m:sPrePr><m:sub>${t("n")}</m:sub><m:sup>${t("k")}</m:sup>${e(t("C"))}</m:sPre>`,
        `<m:sSubSup><m:sSubSupPr>${CTRL}</m:sSubSupPr>${e(t("C"))}<m:sub>${t("n")}</m:sub><m:sup>${t("k")}</m:sup></m:sSubSup>`,
        `<m:borderBox><m:borderBoxPr>${CTRL}</m:borderBoxPr>${e(t("S=2"))}</m:borderBox>`,
      ]).map((x, i) => p(b(`Câu ${i + 1}. `), "Cho ", word(x), " nhé")).join("") + p(b("Câu 13. "), "Công thức riêng dòng:") + `<w:p><m:oMathPara><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr>${word(t("E=mc"))}</m:oMathPara></w:p>`,
      want: [
        "\\frac{a+b}{2}", "a/b", "\\sqrt{x}+\\sqrt[3]{y}", "\\int_{0}^{1}x^{2}dx", "\\sum_{k=1}^{n}k", "\\begin{cases}x+y=2\\\\x-y=0\\end{cases}", "\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}", "\\lim_{x\\to +\\infty}f", "\\vec{u}\\cdot \\overline{z}", "{}_{n}^{k}C", "C_{n}^{k}", "\\boxed{S=2}",
      ].map((latex, i) => `${i + 1} ESSAY | Cho $${latex}$ nhé |`).concat("13 ESSAY | Công thức riêng dòng:¶$$E=mc$$ |"),
    },
    {
      file: "05-danh-so-tu-dong.docx", title: "Đánh số tự động của Word", about: "\"Câu 1.\", \"A.\" và \"a)\" do Word tự đánh, không nằm trong chữ.",
      numbering: `${abstract(0, ["decimal", "Câu %1."], ["upperLetter", "%2."], ["lowerLetter", "%3)"])}<w:num w:numId="5"><w:abstractNumId w:val="0"/></w:num>`,
      body: [
        item(0, "Số nào chẵn?"), item(1, "1"), item(1, r("2", RED)), item(1, "3"), item(1, "5"),
        item(0, "Số nào lẻ?"), item(1, "2"), item(1, "4"), item(1, "7"), item(1, "8"), p("Đáp án: C"),
        item(0, "Xét tính đúng sai của các ý sau"), item(2, "Một là số lẻ"), item(2, "Hai là số lẻ"), p("Đáp án: a) Đúng, b) Sai"),
      ].join(""),
      want: ["1 SINGLE_CHOICE B | Số nào chẵn? | 1 / 2 / 3 / 5", "2 SINGLE_CHOICE C | Số nào lẻ? | 2 / 4 / 7 / 8", "3 TRUE_FALSE ĐS | Xét tính đúng sai của các ý sau | Một là số lẻ / Hai là số lẻ"],
    },
    {
      file: "06-hinh-va-bang.docx", title: "Hình và bảng", about: "Hình chèn trong dòng, hình trôi, hình bị cắt, hình trong phương án, chú thích, bảng, hộp chữ, hình WMF, hình vẽ của Word.",
      parts: [["word/media/image1.png", blue], ["word/media/image2.wmf", wmf], ["rels", relation("p1", "image", "media/image1.png") + relation("p2", "image", "media/image2.wmf")]],
      body: [
        p(b("Câu 1. "), "Quan sát hình vẽ"), styled('<w:jc w:val="center"/>', picture("p1", 200, 100, "Đồ thị hàm số")), styled('<w:jc w:val="center"/>', r("Hình 1. Đồ thị", I)), four("một", "hai", "ba", "bốn"), p("Đáp án: A"),
        p(b("Câu 2. "), "Hình trôi cạnh chữ", floating("p1", 100, 50)), p(b("Câu 3. "), "Hình cắt một nửa"), p(picture("p1", 100, 100, "", '<a:srcRect l="50000"/>')),
        p(b("Câu 4. "), "Đồ thị nào đúng?"), p("A. ", picture("p1", 40, 20), "\tB. ", picture("p1", 40, 20)), p("Đáp án: B"),
        p(b("Câu 5. "), "Cho bảng tần số"), table(["Điểm", "5", "6"], ["Số học sinh", "10", m("2^{3}").replace(/^/, "<w:p>").replace(/$/, "</w:p>")]), p("Tính trung bình."),
        p(b("Câu 6. "), "Có hộp chữ ", shape("Ghi nhớ: a > 0")), p(b("Câu 7. "), "Hình WMF ", picture("p2", 50, 50)), p(b("Câu 8. "), "Hình vẽ bằng Word ", shape()),
      ].join(""),
      want: [
        "1 SINGLE_CHOICE A | Quan sát hình vẽ¶[hình: Đồ thị hàm số; Hình 1. Đồ thị] | một / hai / ba / bốn", "2 ESSAY | Hình trôi cạnh chữ¶[hình] |", "3 ESSAY | Hình cắt một nửa¶[hình cắt] |", "4 SINGLE_CHOICE B | Đồ thị nào đúng? | [hình] / [hình]",
        "5 ESSAY | Cho bảng tần số¶[bảng: Điểm,5,6;Số học sinh,10,$2^{3}$]¶Tính trung bình. |", "6 ESSAY | Có hộp chữ¶Ghi nhớ: a > 0 |", "7 ESSAY | Hình WMF¶[hình] |", "8 ESSAY | Hình vẽ bằng Word [hình vẽ trong Word] |",
      ],
      notes: ["1 hình vẽ bằng công cụ của Word"],
    },
    {
      file: "07-loi-giai-sau-moi-cau.docx", title: "Lời giải ngay dưới mỗi câu", about: "\"Lời giải\", \"Hướng dẫn giải\", \"Chọn B\" đứng sau từng câu.",
      body: [
        p(b("Câu 1. "), "Tập nghiệm của ", m("x^{2}=1"), " là"), four("$\\{1\\}$", "$\\{-1;1\\}$", "$\\{-1\\}$", "$\\varnothing$"), styled('<w:jc w:val="center"/>', b("Lời giải")), p(b("Chọn B")), p("Ta có ", m("x=\\pm 1"), "."),
        p(b("Câu 2. "), "Tính ", m("1+1")), four("1", "2", "3", "4"), p(b("Hướng dẫn giải: ")), p("Cộng lại được 2."), p("Vậy chọn đáp án B."),
        p(b("Câu 3. "), "Tính ", m("3!")), p(b("Lời giải.")), p("Có 6 cách."), p("Đáp số: 6"),
        p(b("Câu 4. "), "Mệnh đề nào đúng?"), four("một", "hai", "ba", "bốn"), p(b("Lời giải")), p("Đáp án đúng là C."), p("Vì ba là số lẻ."),
      ].join(""),
      want: [
        "1 SINGLE_CHOICE B | Tập nghiệm của $x^{2}=1$ là | $\\{1\\}$ / $\\{-1;1\\}$ / $\\{-1\\}$ / $\\varnothing$ | Chọn B¶Ta có $x=\\pm 1$.", "2 SINGLE_CHOICE B | Tính $1+1$ | 1 / 2 / 3 / 4 | Cộng lại được 2.¶Vậy chọn đáp án B.",
        "3 ESSAY | Tính $3!$ | | Có 6 cách.¶Đáp số: 6", "4 SINGLE_CHOICE C | Mệnh đề nào đúng? | một / hai / ba / bốn | Đáp án đúng là C.¶Vì ba là số lẻ.",
      ],
    },
    {
      file: "08-dap-an-cuoi-de.docx", title: "Đáp án và lời giải ở cuối", about: "Đáp án viết liền \"1A 2B\", rồi hướng dẫn giải từng câu ở cuối đề.",
      body: [
        ...[1, 2, 3, 4].flatMap((n) => [p(b(`Câu ${n}. `), `Hỏi ${n}?`), four("a", "b", "c", "d")]), p("Câu 5. Chứng minh ", m("a^{2}\\geq 0")), p("-----HẾT-----"),
        p(b("BẢNG ĐÁP ÁN")), p("1A   2B   3C   4D"), p(b("HƯỚNG DẪN GIẢI CHI TIẾT")), p(b("Câu 1. "), "Rõ ràng."), p(b("Câu 2. "), "Theo định lí."), p(b("Câu 5. "), "Bình phương không âm."),
      ].join(""),
      want: ["1 SINGLE_CHOICE A | Hỏi 1? | a / b / c / d | Rõ ràng.", "2 SINGLE_CHOICE B | Hỏi 2? | a / b / c / d | Theo định lí.", "3 SINGLE_CHOICE C | Hỏi 3? | a / b / c / d", "4 SINGLE_CHOICE D | Hỏi 4? | a / b / c / d", "5 ESSAY | Chứng minh $a^{2}\\ge 0$ | | Bình phương không âm."],
    },
    {
      file: "09-dinh-dang-kho.docx", title: "Định dạng khó", about: "Chữ tổ hợp dấu, sửa có theo dõi, chữ ẩn, font Symbol, chỉ số trên dưới, LaTeX trong $, trường EQ, chú thích, phông .VnTime.",
      body: [
        p("Câu 1. Gõ bằng dấu tổ hợp".normalize("NFD")), p("A. một\tB. hai".normalize("NFD")), p("Đáp án: A".normalize("NFD")),
        p("Câu\u00a02.\u00a0Dấu cách không ngắt"), p("A.\u00a0x\tB.\u00a0y"), p("Đáp án:\u00a0B"),
        p(b("Câu 3. "), "Chữ ", '<w:ins w:id="1" w:author="a"><w:r><w:t>mới</w:t></w:r></w:ins>', '<w:del w:id="2" w:author="a"><w:r><w:delText>cũ</w:delText></w:r></w:del>', r(" ẩn", "<w:vanish/>"), " và ", '<w:r><w:sym w:font="Symbol" w:char="F061"/></w:r>', " H", r("2", '<w:vertAlign w:val="subscript"/>'), "O"),
        p(b("Câu 4. "), "LaTeX $\\frac{1}{2}$ giá $5"), p("Câu 5. Xuống dòng mềm\nA. một\nB. hai\nĐáp án: A"),
        p(b("Câu 6. "), "Trường cũ ", field(" EQ \\f(1;2) "), " và ", field(" HYPERLINK \"http://example.com\" ", "liên kết")),
        p(b("Câu 7. "), "Có chú thích", '<w:r><w:footnoteReference w:id="2"/></w:r>'), p(b("Câu 8. "), r("Ph\u00ad\u00b7ng tr\u00d7nh", '<w:rFonts w:ascii=".VnTime" w:hAnsi=".VnTime"/>')),
        p("Câu ", b("9"), r(".", B), " Chữ bị cắt vụn"), p("A", ". một\t", "B", ". hai"), p("Đáp ", "án", ": B"),
      ].join(""),
      want: [
        "1 SINGLE_CHOICE A | Gõ bằng dấu tổ hợp | một / hai", "2 SINGLE_CHOICE B | Dấu cách không ngắt | x / y", "3 ESSAY | Chữ mới và α H2O |", "4 ESSAY | LaTeX $\\frac{1}{2}$ giá $5 |", "5 SINGLE_CHOICE A | Xuống dòng mềm | một / hai",
        "6 ESSAY | Trường cũ [EQ \\f(1;2)] và liên kết |", "7 ESSAY | Có chú thích |", "8 ESSAY | Ph·ng tr×nh |", "9 SINGLE_CHOICE B | Chữ bị cắt vụn | một / hai",
      ],
      notes: ["trường EQ", "chú thích cuối trang", "phông chữ cũ"],
    },
    {
      file: "10-tu-luan.docx", title: "Đề tự luận", about: "Bài có điểm, các ý a) b), hướng dẫn chấm và bài giải.",
      body: [
        p(b("Bài 1 (2 điểm). "), "Giải phương trình"), p("a) ", m("x+1=2")), p("b) ", m("x^{2}=4")), p("Hướng dẫn chấm: mỗi ý 1 điểm"),
        p(b("Bài 2. (3,5 điểm) "), "Cho tam giác ABC vuông tại A."), p("a) Tính BC"), p("b) Chứng minh ", m("AH\\perp BC")), p("Lời giải:"), p("a) ", m("BC=5"), " cm"), p("b) Hiển nhiên."),
      ].join(""),
      want: ["1 ESSAY | Giải phương trình¶a) $x+1=2$¶b) $x^{2}=4$ | | | mỗi ý 1 điểm", "2 ESSAY | Cho tam giác ABC vuông tại A.¶a) Tính BC¶b) Chứng minh $AH\\perp BC$ | | a) $BC=5$ cm¶b) Hiển nhiên."],
    },
    {
      file: "11-chi-co-so.docx", title: "Chỉ đánh số, không có chữ \"Câu\"", about: "\"1.\", \"2.\" ở đầu câu; đáp án \"1-B; 2-A\".",
      body: [p("1. Thủ đô của Việt Nam?"), p("A. Huế\tB. Hà Nội\tC. Đà Nẵng\tD. Vinh"), p("2. Số bé nhất?"), p("A. 0\tB. 1\tC. 2\tD. 3"), p("ĐÁP ÁN:"), p("1-B; 2-A")].join(""),
      want: ["1 SINGLE_CHOICE B | Thủ đô của Việt Nam? | Huế / Hà Nội / Đà Nẵng / Vinh", "2 SINGLE_CHOICE A | Số bé nhất? | 0 / 1 / 2 / 3"],
    },
    {
      file: "12-dap-an-lech.docx", title: "Đáp án mâu thuẫn hoặc thiếu", about: "Bảng đáp án khác phương án tô đỏ, câu không có đáp án, đáp án thừa. Phần mềm phải báo, không tự đoán.",
      body: [p("Câu 1. Tô đỏ A, bảng ghi B"), p(r("A. một", RED)), p("B. hai"), p("Câu 2. Không có đáp án"), p("A. một\tB. hai"), p("BẢNG ĐÁP ÁN"), p("1.B 7.C")].join(""),
      want: ["1 SINGLE_CHOICE B | Tô đỏ A, bảng ghi B | một / hai | | nghi ngờ", "2 SINGLE_CHOICE | Không có đáp án | một / hai | | thiếu"],
    },
    {
      file: "14-bang-dap-an-dung-sai.docx", title: "Các kiểu bảng đáp án", about: "Đáp án đúng sai theo hàng, theo cột a b c d, viết liền ĐSĐS; đáp án trắc nghiệm theo cặp và theo hàng dài.",
      body: [
        p("PHẦN I. TRẮC NGHIỆM"), ...[1, 2, 3, 4].flatMap((n) => [p(`Câu ${n}: Hỏi ${n}?`), four("a", "b", "c", "d")]),
        p("PHẦN II. ĐÚNG SAI"), ...[1, 2].flatMap((n) => [p(`Câu ${n}: Xét ${n}`), p("a) một"), p("b) hai"), p("c) ba"), p("d) bốn")]),
        p("PHẦN III. TRẢ LỜI NGẮN"), p("Câu 1: Tính 1"), p("Câu 2: Tính 2"),
        p("ĐÁP ÁN ĐỀ 101"), p("PHẦN I"), table(["1.A", "2.C"], ["3.B", "4.D"]), p("PHẦN II"), table(["Câu", "1", "2"], ["a)", "Đ", "S"], ["b)", "S", "S"], ["c)", "Đ", "Đ"], ["d)", "Đ", "S"]), p("PHẦN III"), table(["1", "-1,5"], ["2", "12"]),
      ].join(""),
      want: ["1 SINGLE_CHOICE A | Hỏi 1? | a / b / c / d", "2 SINGLE_CHOICE C | Hỏi 2? | a / b / c / d", "3 SINGLE_CHOICE B | Hỏi 3? | a / b / c / d", "4 SINGLE_CHOICE D | Hỏi 4? | a / b / c / d", "1 TRUE_FALSE ĐSĐĐ | Xét 1 | một / hai / ba / bốn", "2 TRUE_FALSE SSĐS | Xét 2 | một / hai / ba / bốn", "1 SHORT_ANSWER -1,5 | Tính 1", "2 SHORT_ANSWER 12 | Tính 2"],
    },
    {
      file: "13-khong-co-cau-hoi.docx", title: "Tệp không có câu hỏi", about: "Một giáo án bình thường: phần mềm phải nói là không thấy câu nào.",
      body: [p(b("GIÁO ÁN")), p("Mục tiêu: học sinh hiểu câu 1 và câu 2 của bài trước."), p("Hoạt động 1. Khởi động")].join(""),
      want: [],
    },
  ];
}

/** The file itself, with every part Word asks for. */
export async function sampleFile({ body, parts = [], numbering }: Sample): Promise<Uint8Array> {
  const own = parts.find(([name]) => name === "rels")?.[1] ?? "";
  const kinds = [["bin", "application/vnd.openxmlformats-officedocument.oleObject"], ["png", "image/png"], ["wmf", "image/x-wmf"], ["rels", "application/vnd.openxmlformats-package.relationships+xml"], ["xml", "application/xml"]];
  const main = (name: string, kind: string) => `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`;
  const notes = body.includes("footnoteReference");
  const note = (id: number, type: string, text: string) => `<w:footnote${type && ` w:type="${type}"`} w:id="${id}">${p(text)}</w:footnote>`;
  return zip([
    ["[Content_Types].xml", `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${kinds.map(([x, type]) => `<Default Extension="${x}" ContentType="${type}"/>`).join("")}${main("document", "document.main")}${numbering ? main("numbering", "numbering") : ""}${notes ? main("footnotes", "footnotes") : ""}</Types>`],
    ["_rels/.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relation("r1", "officeDocument", "word/document.xml")}</Relationships>`],
    ["word/_rels/document.xml.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${own}${numbering ? relation("n1", "numbering", "numbering.xml") : ""}${notes ? relation("n2", "footnotes", "footnotes.xml") : ""}</Relationships>`],
    ["word/document.xml", `${HEAD}<w:document ${NS} mc:Ignorable=""><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`],
    ...(numbering ? [["word/numbering.xml", `${HEAD}<w:numbering ${NS}>${numbering}</w:numbering>`] as [string, string]] : []),
    ...(notes ? [["word/footnotes.xml", `${HEAD}<w:footnotes ${NS}>${note(0, "separator", "")}${note(1, "continuationSeparator", "")}${note(2, "", "Theo sách giáo khoa.")}</w:footnotes>`] as [string, string]] : []),
    ...parts.filter(([name]) => name !== "rels"),
  ]);
}
