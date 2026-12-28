// The buttons of the formula panel. "#@" takes the selection, "#?" is an empty box to fill.
// A row is [Vietnamese name, LaTeX to insert, LaTeX drawn on the button when it is not the same].
type Row = [name: string, latex: string, shown?: string];

/** Units of measure, upright and set off from the number before them. */
const units = (names: string): Row[] => names.split(" ").map((u) => [`Đơn vị ${u}`, `\\,\\mathrm{${u}}`]);
/** A button for a symbol: the LaTeX is what is drawn. */
const symbols = (list: [string, string][]): Row[] => list;
const greek = (prefix: string, names: string): Row[] => names.split(" ").map((n) => [`${prefix} ${n}`, `\\${n}`]);
// The capitals that look like Latin letters have no command of their own.
const CAPITALS = "A:alpha B:beta Gamma Delta E:epsilon Z:zeta H:eta Theta I:iota K:kappa Lambda M:mu N:nu Xi O:omicron Pi P:rho Sigma T:tau Upsilon Phi X:chi Psi Omega";

export const MATRIX_KINDS: [env: string, name: string][] = [
  ["pmatrix", "Ngoặc tròn"], ["bmatrix", "Ngoặc vuông"], ["vmatrix", "Định thức"], ["matrix", "Không ngoặc"],
];
export const matrixTemplate = (env: string, rows: number, columns: number) =>
  `\\begin{${env}}${Array(rows).fill(Array(columns).fill("#?").join("&")).join("\\\\")}\\end{${env}}`;

const GROUPS: [name: string, rows: Row[]][] = [
  ["Cơ bản", symbols([
    ["Cộng", "+"], ["Trừ", "-"], ["Nhân", "\\times"], ["Chia", "\\div"], ["Dấu chấm nhân", "\\cdot"], ["Bằng", "="], ["Khác", "\\ne"],
    ["Nhỏ hơn", "<"], ["Lớn hơn", ">"], ["Nhỏ hơn hoặc bằng", "\\le"], ["Lớn hơn hoặc bằng", "\\ge"], ["Cộng trừ", "\\pm"], ["Trừ cộng", "\\mp"],
  ])],
  ["Tiểu học", [
    ["Đặt tính cộng", "\\begin{array}{r}+\\underline{\\begin{array}{r}#?\\\\#?\\end{array}}\\\\#?\\end{array}"],
    ["Đặt tính trừ", "\\begin{array}{r}-\\underline{\\begin{array}{r}#?\\\\#?\\end{array}}\\\\#?\\end{array}"],
    ["Đặt tính nhân", "\\begin{array}{r}\\times\\underline{\\begin{array}{r}#?\\\\#?\\end{array}}\\\\#?\\end{array}"],
    ["Đặt tính chia", "\\begin{array}{r|l}#?&\\underline{#?}\\\\#?&#?\\end{array}"],
    ["Phép chia có dư", "#?:#?=#?\\text{ (dư }#?\\text{)}"], ["Dấu chia hai chấm", ":"], ["Tỉ số phần trăm", "#@\\%"], ["Ô trống cần điền", "\\square"],
    ...units("mm cm dm m km g kg ha l ml"),
    ["Xăng-ti-mét vuông", "\\,\\mathrm{cm}^{2}"], ["Mét vuông", "\\,\\mathrm{m}^{2}"], ["Mét khối", "\\,\\mathrm{m}^{3}"], ["Độ C", "^{\\circ}\\mathrm{C}", "\\square^{\\circ}\\mathrm{C}"],
    ["Ki-lô-mét trên giờ", "\\,\\mathrm{km/h}"], ["Đồng", "\\text{ đồng}"], ["Giờ, phút", "#?\\text{ giờ }#?\\text{ phút}"],
  ]],
  ["Phân số", [
    ["Phân số", "\\frac{#@}{#?}"], ["Phân số cỡ lớn", "\\dfrac{#@}{#?}"], ["Hỗn số", "#?\\frac{#?}{#?}"],
    ["Phân số lồng nhau", "\\dfrac{#@}{#?+\\dfrac{#?}{#?}}"],
  ]],
  ["Mũ, chỉ số", [
    ["Lũy thừa", "#@^{#?}"], ["Chỉ số dưới", "#@_{#?}"], ["Mũ và chỉ số dưới", "#@_{#?}^{#?}"], ["Chỉ số bên trái", "{}_{#?}^{#?}#@"],
    ["Bình phương", "#@^{2}"], ["e mũ", "\\mathrm{e}^{#?}"],
  ]],
  ["Căn", [["Căn bậc hai", "\\sqrt{#@}"], ["Căn bậc ba", "\\sqrt[3]{#@}"], ["Căn bậc n", "\\sqrt[#?]{#@}"]]],
  ["Tích phân", [
    ["Nguyên hàm", "\\int #@\\,\\mathrm{d}x"], ["Tích phân", "\\int_{#?}^{#?}#@\\,\\mathrm{d}x"], ["Tích phân hai lớp", "\\iint_{#?}#@\\,\\mathrm{d}x\\,\\mathrm{d}y"],
    ["Tích phân ba lớp", "\\iiint_{#?}#@\\,\\mathrm{d}V"], ["Tích phân đường kín", "\\oint_{#?}#@\\,\\mathrm{d}s"], ["Tích phân mặt kín", "\\oiint_{#?}#@\\,\\mathrm{d}S"],
    ["Tích phân đường", "\\int_{#?}#@\\,\\mathrm{d}s"], ["Tích phân đường loại hai", "\\int_{#?}#?\\,\\mathrm{d}x+#?\\,\\mathrm{d}y"], ["Tích phân mặt", "\\iint_{#?}#@\\,\\mathrm{d}S"],
  ]],
  ["Tổng, tích", [
    ["Ký hiệu tổng", "\\sum #@"], ["Tổng có cận", "\\sum_{#?}^{#?}#@"], ["Ký hiệu tích", "\\prod #@"], ["Tích có cận", "\\prod_{#?}^{#?}#@"],
    ["Hợp nhiều tập", "\\bigcup_{#?}^{#?}#@"], ["Giao nhiều tập", "\\bigcap_{#?}^{#?}#@"],
  ]],
  ["Giới hạn", [
    ["Giới hạn", "\\lim_{x\\to #?}#@"], ["Giới hạn tại dương vô cực", "\\lim_{x\\to+\\infty}#@"], ["Giới hạn tại âm vô cực", "\\lim_{x\\to-\\infty}#@"],
    ["Giới hạn bên phải", "\\lim_{x\\to #?^{+}}#@"], ["Giới hạn bên trái", "\\lim_{x\\to #?^{-}}#@"], ["Giới hạn dãy số", "\\lim_{n\\to+\\infty}#@"],
    ["Giới hạn trên", "\\limsup_{n\\to\\infty}#@"], ["Giới hạn dưới", "\\liminf_{n\\to\\infty}#@"],
  ]],
  ["Ma trận, hệ", [
    ["Hệ hai phương trình", "\\begin{cases}#?\\\\#?\\end{cases}"], ["Hệ ba phương trình", "\\begin{cases}#?\\\\#?\\\\#?\\end{cases}"],
    ["Hàm cho bởi nhiều công thức", "\\begin{cases}#?&\\text{khi }#?\\\\#?&\\text{khi }#?\\end{cases}"],
    ["Ma trận mở rộng", "\\left(\\begin{array}{cc|c}#?&#?&#?\\\\#?&#?&#?\\end{array}\\right)"],
    ["Hoặc", "\\left[\\begin{array}{l}#?\\\\#?\\end{array}\\right."], ["Nhiều dòng thẳng dấu bằng", "\\begin{aligned}#?&=#?\\\\&=#?\\end{aligned}"],
  ]],
  ["Ngoặc", [
    ["Ngoặc tròn", "\\left(#@\\right)"], ["Ngoặc vuông", "\\left[#@\\right]"], ["Ngoặc nhọn", "\\left\\{#@\\right\\}"],
    ["Ngoặc góc", "\\left\\langle #@\\right\\rangle"], ["Giá trị tuyệt đối", "\\left|#@\\right|"], ["Chuẩn", "\\left\\Vert #@\\right\\Vert"],
    ["Phần nguyên", "\\left\\lfloor #@\\right\\rfloor"], ["Làm tròn lên", "\\left\\lceil #@\\right\\rceil"],
    ["Nửa khoảng đóng trái", "\\left[#?;#?\\right)"], ["Nửa khoảng đóng phải", "\\left(#?;#?\\right]"],
  ]],
  ["Hàm số", [
    ...["sin", "cos", "tan", "cot", "arcsin", "arccos", "arctan", "ln", "log"].map((f): Row => [`Hàm ${f}`, `\\${f} #@`]),
    ["Hàm log cơ số a", "\\log_{#?}#@"], ["Hàm exp", "\\exp #@"], ["Hàm f(x)", "f\\left(#@\\right)"],
  ]],
  ["Chữ Hy Lạp", [
    ...greek("Chữ", "alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa varkappa lambda mu nu xi omicron pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega digamma"),
    ...CAPITALS.split(" ").map((c): Row => {
      const [letter, name = letter.toLowerCase()] = c.split(":");
      return [`Chữ hoa ${name}`, letter.length === 1 ? `\\mathrm{${letter}}` : `\\${letter}`];
    }),
  ]],
  ["Tập hợp", [
    ...symbols([
      ["Thuộc", "\\in"], ["Không thuộc", "\\notin"], ["Tập con", "\\subset"], ["Tập con hoặc bằng", "\\subseteq"], ["Không là tập con", "\\not\\subset"],
      ["Chứa", "\\supset"], ["Hợp", "\\cup"], ["Giao", "\\cap"], ["Hiệu hai tập", "\\setminus"], ["Tập rỗng", "\\varnothing"],
      ["Số tự nhiên", "\\mathbb{N}"], ["Số nguyên", "\\mathbb{Z}"], ["Số hữu tỉ", "\\mathbb{Q}"], ["Số thực", "\\mathbb{R}"], ["Số phức", "\\mathbb{C}"],
    ]),
    ...symbols([
      ["Hiệu đối xứng", "\\bigtriangleup"], ["Không là tập con hoặc bằng", "\\nsubseteq"], ["Tập con thực sự", "\\subsetneq"], ["Chứa hoặc bằng", "\\supseteq"], ["Alep", "\\aleph"],
    ]),
    ["Tập các tập con", "\\mathcal{P}\\left(#@\\right)"],
    ["Phần bù", "\\complement_{#?}#@"], ["Tập hợp theo tính chất", "\\left\\{#?\\mid #?\\right\\}"],
  ]],
  ["Logic", symbols([
    ["Với mọi", "\\forall"], ["Tồn tại", "\\exists"], ["Không tồn tại", "\\nexists"], ["Và", "\\wedge"], ["Hoặc (logic)", "\\vee"], ["Phủ định", "\\neg"],
    ["Suy ra", "\\Rightarrow"], ["Được suy ra từ", "\\Leftarrow"], ["Tương đương", "\\Leftrightarrow"],
    ["Hoặc loại trừ", "\\oplus"], ["Suy diễn được", "\\vdash"], ["Thỏa mãn (mô hình)", "\\models"], ["Hằng đúng", "\\top"], ["Hằng sai", "\\bot"], ["Vì", "\\because"], ["Do đó", "\\therefore"],
  ])],
  ["Hình học", [
    ["Góc (mũ)", "\\widehat{#@}"], ["Ký hiệu góc", "\\angle"], ["Vectơ", "\\overrightarrow{#@}"], ["Vectơ một chữ", "\\vec{#@}"],
    ["Cung", "\\overset{\\frown}{#@}"], ["Đoạn thẳng", "\\overline{#@}"], ["Độ", "^{\\circ}", "\\square^{\\circ}"],
    ["Tọa độ trong mặt phẳng", "\\left(#?;#?\\right)"], ["Tọa độ trong không gian", "\\left(#?;#?;#?\\right)"], ["Tích vô hướng", "\\vec{#?}\\cdot\\vec{#?}"], ["Tích có hướng", "\\left[\\vec{#?},\\vec{#?}\\right]"],
    ...symbols([
      ["Tam giác", "\\triangle"], ["Vuông góc", "\\perp"], ["Song song", "\\parallel"], ["Không song song", "\\nparallel"], ["Đồng dạng", "\\backsim"], ["Bằng nhau (hình)", "\\cong"],
      ["Góc đo được", "\\measuredangle"], ["Không vuông góc", "\\not\\perp"], ["Hình tròn", "\\bigcirc"],
    ]),
  ]],
  ["Đạo hàm, vi phân", [
    ["Đạo hàm f phẩy", "f'\\left(#@\\right)"], ["Đạo hàm cấp hai", "f''\\left(#@\\right)"], ["Đạo hàm theo x", "\\frac{\\mathrm{d}#@}{\\mathrm{d}x}"],
    ["Đạo hàm riêng", "\\frac{\\partial #@}{\\partial x}"], ["Đạo hàm riêng cấp hai", "\\frac{\\partial^{2}#@}{\\partial x^{2}}"],
    ["Đạo hàm riêng hỗn hợp", "\\frac{\\partial^{2}#@}{\\partial x\\,\\partial y}"], ["Ký hiệu riêng", "\\partial"], ["Gradient", "\\nabla #@"],
    ["Vi phân dx", "\\mathrm{d}x"], ["Phương trình vi phân cấp hai", "y''+#?y'+#?y=#?"], ["Đạo hàm cấp n", "f^{\\left(#?\\right)}\\left(#?\\right)"], ["Thế cận", "\\left.#@\\right|_{#?}^{#?}"],
  ]],
  ["Thống kê", [
    ["Trung bình", "\\overline{x}"], ["Phương sai mẫu", "s^{2}"], ["Phương sai", "\\sigma^{2}"], ["Độ lệch chuẩn", "\\sigma"],
    ["Xác suất", "P\\left(#@\\right)"], ["Xác suất có điều kiện", "P\\left(#?\\mid #?\\right)"],
    ["Tổ hợp", "\\mathrm{C}_{#?}^{#?}"], ["Chỉnh hợp", "\\mathrm{A}_{#?}^{#?}"], ["Hệ số nhị thức", "\\binom{#?}{#?}"],
    ["Kỳ vọng", "E\\left(#@\\right)"], ["Phương sai của biến", "D\\left(#@\\right)"], ["Phân phối chuẩn", "\\mathrm{N}\\left(#?;#?\\right)"],
    ["Phân phối nhị thức", "\\mathrm{B}\\left(#?;#?\\right)"], ["Hiệp phương sai", "\\operatorname{Cov}\\left(#?,#?\\right)"], ["Hoán vị", "\\mathrm{P}_{#?}"], ["Giai thừa", "#@!"],
  ]],
  ["Đại học", [
    ["Ma trận chuyển vị", "#@^{\\mathsf{T}}"], ["Ma trận nghịch đảo", "#@^{-1}"], ["Định thức của", "\\det\\left(#@\\right)"], ["Hạng", "\\operatorname{rank}\\left(#@\\right)"],
    ["Vết", "\\operatorname{tr}\\left(#@\\right)"], ["Hạt nhân", "\\ker #@"], ["Ảnh của ánh xạ", "\\operatorname{Im}#@"], ["Số chiều", "\\dim #@"], ["Không gian sinh bởi", "\\operatorname{span}\\left\\{#@\\right\\}"],
    ["Tích trong", "\\left\\langle #?,#?\\right\\rangle"], ["Tích tensor", "\\otimes"], ["Tổng trực tiếp", "\\bigoplus_{#?}^{#?}#@"],
    ["Nhỏ nhất theo", "\\min_{#?}#@"], ["Lớn nhất theo", "\\max_{#?}#@"], ["Cận trên đúng", "\\sup_{#?}#@"], ["Cận dưới đúng", "\\inf_{#?}#@"],
    ["Điểm đạt nhỏ nhất", "\\operatorname*{argmin}_{#?}#@"], ["Điểm đạt lớn nhất", "\\operatorname*{argmax}_{#?}#@"],
    ["Đồng dư", "#?\\equiv #?\\pmod{#?}"], ["Phép chia lấy dư", "#?\\bmod #?"], ["Chia hết", "\\mid"], ["Không chia hết", "\\nmid"], ["Ước chung lớn nhất", "\\gcd\\left(#?,#?\\right)"],
    ["O lớn", "O\\left(#@\\right)"], ["Toán tử Laplace", "\\Delta #@"], ["Div", "\\nabla\\cdot #@"], ["Rot", "\\nabla\\times #@"],
  ]],
  ["Ký hiệu khác", [
    ...symbols([
      ["Vô cực", "\\infty"], ["Dương vô cực", "+\\infty"], ["Âm vô cực", "-\\infty"], ["Xấp xỉ", "\\approx"], ["Đồng nhất", "\\equiv"], ["Tương tự", "\\sim"],
      ["Tỉ lệ với", "\\propto"], ["Rất nhỏ so với", "\\ll"], ["Rất lớn so với", "\\gg"], ["Đứng trước", "\\prec"], ["Đứng sau", "\\succ"], ["Tương đương tiệm cận", "\\asymp"], ["Xấp xỉ bằng", "\\simeq"],
      ["Hợp thành", "\\circ"], ["Dấu sao", "\\ast"], ["Ba chấm dọc", "\\vdots"], ["Ba chấm chéo", "\\ddots"], ["Ba chấm giữa", "\\cdots"], ["Ba chấm dưới", "\\ldots"], ["Mũi tên phải", "\\to"], ["Mũi tên trái", "\\leftarrow"],
      ["Mũi tên hai chiều", "\\leftrightarrow"], ["Ánh xạ", "\\mapsto"], ["Mũi tên lên", "\\uparrow"], ["Mũi tên xuống", "\\downarrow"],
    ]),
    ["Gạch trên", "\\overline{#@}"], ["Gạch dưới", "\\underline{#@}"], ["Ngoặc ôm dưới", "\\underbrace{#@}_{#?}"], ["Ngoặc ôm trên", "\\overbrace{#@}^{#?}"],
    ["Mũi tên có chữ", "\\xrightarrow{#?}"], ["Dấu mũ", "\\hat{#@}"], ["Dấu chấm trên", "\\dot{#@}"], ["Đóng khung", "\\boxed{#@}"],
    // MathLive cannot make a box to type words into: the words teachers put inside a formula are buttons.
    ["Chữ “và”", "\\text{ và }"], ["Chữ “hoặc”", "\\text{ hoặc }"], ["Chữ “với”", "\\text{ với }"], ["Chữ “nếu”", "\\text{ nếu }"],
  ]],
];

/** `shown` is the LaTeX drawn on the button: an empty box where something is to be filled in. */
export const FORMULA_GROUPS: { name: string; items: [name: string, shown: string, latex: string][] }[] = GROUPS.map(([name, rows]) => ({
  name,
  items: rows.map(([label, latex, shown]) => [label, shown ?? latex.replace(/#[@?]/g, "\\square "), latex]),
}));

/** Left of the caret, these are nothing a power or an index could sit on. */
const OPERATOR = /^([-=+<>,;:([{]|\\(le|ge|leq|geq|ne|neq|cdot|times|div|pm|mp|in|to|approx|Rightarrow|Leftrightarrow))$/;

/**
 * A template as it must be inserted. MathLive on its own fills "#@" with whatever precedes the caret; here only a
 * selection goes in, and a power or index sits on what is left of the caret. `left` is that atom's LaTeX ("" for none);
 * `wrap` means it already has that script and must be braced, as LaTeX refuses two of them.
 */
export function fitTemplate(latex: string, selected: boolean, left: string): { latex: string; wrap?: boolean } {
  if (selected) return { latex };
  const script = /^(?:#@)?([\^_])/.exec(latex);
  if (!script) return { latex: latex.replaceAll("#@", "#?") };
  const rest = latex.replace("#@", "");
  if (!left || OPERATOR.test(left)) return { latex: latex.replace("#@", "#?") };
  // The atom left of the caret is a script of its own: a second one of the same kind needs braces around the first.
  const both = rest.includes("^") && rest.includes("_");
  const clash = /^[\^_]/.test(left) && (both || left.includes(script[1]));
  return clash ? { latex: `{#@}${rest}`, wrap: true } : { latex: rest };
}
