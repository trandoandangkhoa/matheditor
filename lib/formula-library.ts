// The library of whole formulas: those that come with the app, and the shape of a teacher's own (API /formulas).
// School levels only help to find a formula; nothing is hidden from anyone because of them.

export const LEVELS = { PRIMARY: "Tiểu học", LOWER_SECONDARY: "THCS", UPPER_SECONDARY: "THPT", UNIVERSITY: "Cao đẳng, Đại học" } as const;
export type FormulaLevel = keyof typeof LEVELS;

export type LibraryFormula = {
  /** "app:<name>" for one of the app's own, otherwise the id the API gave. Favourites refer to it. */
  key: string;
  name: string; latex: string; level: FormulaLevel; topic: string; chapter: string;
};
/** One stored by the API. */
export type StoredFormula = Omit<LibraryFormula, "key"> & {
  id: string; visibility: "PRIVATE" | "ORGANIZATION"; is_mine: boolean; version_no: number; updated_at: string; row_version: number;
};
export type FormulaVersion = { version_no: number; name: string; latex: string; created_at: string };

const P = "PRIMARY", S = "LOWER_SECONDARY", H = "UPPER_SECONDARY", U = "UNIVERSITY";
type Row = [id: string, name: string, latex: string];
const DATA: [level: FormulaLevel, topic: string, chapter: string, rows: Row[]][] = [
  [P, "Số học", "Phép tính", [
    ["add-commute", "Tính chất giao hoán của phép cộng", "a+b=b+a"],
    ["mul-distribute", "Nhân một số với một tổng", "a\\times(b+c)=a\\times b+a\\times c"],
    ["average", "Trung bình cộng của ba số", "(a+b+c):3"],
    ["column-add", "Ví dụ đặt tính cộng", "\\begin{array}{r}+\\underline{\\begin{array}{r}125\\\\48\\end{array}}\\\\173\\end{array}"],
  ]],
  [P, "Số học", "Phân số", [
    ["fraction-add", "Cộng hai phân số cùng mẫu số", "\\frac{a}{c}+\\frac{b}{c}=\\frac{a+b}{c}"],
    ["fraction-mul", "Nhân hai phân số", "\\frac{a}{b}\\times\\frac{c}{d}=\\frac{a\\times c}{b\\times d}"],
    ["fraction-div", "Chia hai phân số", "\\frac{a}{b}:\\frac{c}{d}=\\frac{a}{b}\\times\\frac{d}{c}"],
    ["mixed-number", "Đổi hỗn số thành phân số", "2\\frac{3}{5}=\\frac{2\\times5+3}{5}=\\frac{13}{5}"],
  ]],
  [P, "Hình học", "Chu vi, diện tích, thể tích", [
    ["rect-perimeter", "Chu vi hình chữ nhật", "P=(a+b)\\times2"], ["rect-area", "Diện tích hình chữ nhật", "S=a\\times b"], ["square-area", "Diện tích hình vuông", "S=a\\times a"],
    ["triangle-area", "Diện tích hình tam giác", "S=\\frac{a\\times h}{2}"], ["trapezoid-area", "Diện tích hình thang", "S=\\frac{(a+b)\\times h}{2}"],
    ["circle-perimeter-p", "Chu vi hình tròn", "C=r\\times2\\times3{,}14"], ["circle-area-p", "Diện tích hình tròn", "S=r\\times r\\times3{,}14"], ["box-volume", "Thể tích hình hộp chữ nhật", "V=a\\times b\\times c"],
  ]],
  [P, "Đại lượng", "Chuyển động đều", [["speed", "Vận tốc", "v=s:t"], ["distance", "Quãng đường", "s=v\\times t"], ["time", "Thời gian", "t=s:v"]]],

  [S, "Đại số", "Hằng đẳng thức", [
    ["square-sum", "Bình phương của một tổng", "(a+b)^{2}=a^{2}+2ab+b^{2}"], ["square-diff", "Bình phương của một hiệu", "(a-b)^{2}=a^{2}-2ab+b^{2}"], ["diff-squares", "Hiệu hai bình phương", "a^{2}-b^{2}=(a-b)(a+b)"],
    ["cube-sum", "Lập phương của một tổng", "(a+b)^{3}=a^{3}+3a^{2}b+3ab^{2}+b^{3}"], ["cube-diff", "Lập phương của một hiệu", "(a-b)^{3}=a^{3}-3a^{2}b+3ab^{2}-b^{3}"],
    ["sum-cubes", "Tổng hai lập phương", "a^{3}+b^{3}=(a+b)(a^{2}-ab+b^{2})"], ["diff-cubes", "Hiệu hai lập phương", "a^{3}-b^{3}=(a-b)(a^{2}+ab+b^{2})"],
  ]],
  [S, "Đại số", "Lũy thừa", [["power-mul", "Nhân hai lũy thừa cùng cơ số", "a^{m}\\cdot a^{n}=a^{m+n}"], ["power-div", "Chia hai lũy thừa cùng cơ số", "a^{m}:a^{n}=a^{m-n}\\ (a\\neq0,m\\ge n)"], ["power-power", "Lũy thừa của lũy thừa", "(a^{m})^{n}=a^{m\\cdot n}"]]],
  [S, "Đại số", "Căn thức", [
    ["root-square", "Căn của bình phương", "\\sqrt{A^{2}}=\\left|A\\right|"], ["root-product", "Căn của một tích", "\\sqrt{A\\cdot B}=\\sqrt{A}\\cdot\\sqrt{B}\\ (A\\ge0,B\\ge0)"],
    ["root-quotient", "Căn của một thương", "\\sqrt{\\frac{A}{B}}=\\frac{\\sqrt{A}}{\\sqrt{B}}\\ (A\\ge0,B>0)"], ["root-rationalize", "Trục căn thức ở mẫu", "\\frac{C}{\\sqrt{A}\\pm B}=\\frac{C(\\sqrt{A}\\mp B)}{A-B^{2}}"],
  ]],
  [S, "Đại số", "Phương trình, hệ phương trình", [
    ["quadratic", "Phương trình bậc hai", "ax^{2}+bx+c=0\\ (a\\neq0)"], ["discriminant", "Biệt thức", "\\Delta=b^{2}-4ac"], ["quadratic-roots", "Nghiệm của phương trình bậc hai", "x_{1,2}=\\frac{-b\\pm\\sqrt{\\Delta}}{2a}"],
    ["vieta", "Định lí Viète", "\\begin{cases}x_{1}+x_{2}=-\\dfrac{b}{a}\\\\x_{1}x_{2}=\\dfrac{c}{a}\\end{cases}"], ["system-2", "Hệ hai phương trình bậc nhất hai ẩn", "\\begin{cases}ax+by=c\\\\a'x+b'y=c'\\end{cases}"],
  ]],
  [S, "Hình học", "Tam giác, đường tròn", [
    ["pythagoras", "Định lí Pythagore", "BC^{2}=AB^{2}+AC^{2}"], ["triangle-angles", "Tổng ba góc của tam giác", "\\widehat{A}+\\widehat{B}+\\widehat{C}=180^{\\circ}"], ["thales", "Định lí Thalès", "\\frac{AM}{AB}=\\frac{AN}{AC}=\\frac{MN}{BC}"],
    ["altitude", "Đường cao trong tam giác vuông", "\\frac{1}{h^{2}}=\\frac{1}{b^{2}}+\\frac{1}{c^{2}}"], ["right-trig", "Tỉ số lượng giác của góc nhọn", "\\sin B=\\frac{AC}{BC},\\ \\cos B=\\frac{AB}{BC},\\ \\tan B=\\frac{AC}{AB}"],
    ["circle-area", "Diện tích hình tròn", "S=\\pi R^{2}"], ["arc-length", "Độ dài cung tròn", "l=\\frac{\\pi Rn}{180}"], ["sector-area", "Diện tích hình quạt tròn", "S=\\frac{\\pi R^{2}n}{360}"],
    ["cylinder", "Thể tích hình trụ", "V=\\pi R^{2}h"], ["cone", "Thể tích hình nón", "V=\\frac{1}{3}\\pi R^{2}h"], ["sphere", "Thể tích hình cầu", "V=\\frac{4}{3}\\pi R^{3}"],
  ]],

  [H, "Lượng giác", "Công thức lượng giác", [
    ["trig-basic", "Hệ thức cơ bản", "\\sin^{2}\\alpha+\\cos^{2}\\alpha=1"], ["trig-sin-sum", "Sin của tổng, hiệu", "\\sin(a\\pm b)=\\sin a\\cos b\\pm\\cos a\\sin b"], ["trig-cos-sum", "Cos của tổng, hiệu", "\\cos(a\\pm b)=\\cos a\\cos b\\mp\\sin a\\sin b"],
    ["trig-tan-sum", "Tan của tổng", "\\tan(a+b)=\\frac{\\tan a+\\tan b}{1-\\tan a\\tan b}"], ["trig-double-sin", "Sin góc nhân đôi", "\\sin2a=2\\sin a\\cos a"],
    ["trig-double-cos", "Cos góc nhân đôi", "\\cos2a=\\cos^{2}a-\\sin^{2}a=2\\cos^{2}a-1=1-2\\sin^{2}a"],
    ["trig-sin-eq", "Phương trình sin x = sin α", "\\sin x=\\sin\\alpha\\Leftrightarrow\\left[\\begin{array}{l}x=\\alpha+k2\\pi\\\\x=\\pi-\\alpha+k2\\pi\\end{array}\\right.(k\\in\\mathbb{Z})"],
  ]],
  [H, "Lượng giác", "Hệ thức lượng trong tam giác", [
    ["law-cosines", "Định lí côsin", "a^{2}=b^{2}+c^{2}-2bc\\cos A"], ["law-sines", "Định lí sin", "\\frac{a}{\\sin A}=\\frac{b}{\\sin B}=\\frac{c}{\\sin C}=2R"], ["heron", "Công thức Heron", "S=\\sqrt{p(p-a)(p-b)(p-c)}"],
  ]],
  [H, "Đại số", "Mũ và lôgarit", [
    ["log-product", "Lôgarit của tích", "\\log_{a}(xy)=\\log_{a}x+\\log_{a}y"], ["log-quotient", "Lôgarit của thương", "\\log_{a}\\frac{x}{y}=\\log_{a}x-\\log_{a}y"], ["log-power", "Lôgarit của lũy thừa", "\\log_{a}x^{\\alpha}=\\alpha\\log_{a}x"], ["log-base", "Đổi cơ số", "\\log_{a}b=\\frac{\\log_{c}b}{\\log_{c}a}"],
  ]],
  [H, "Đại số", "Dãy số, cấp số", [
    ["arithmetic-term", "Số hạng tổng quát của cấp số cộng", "u_{n}=u_{1}+(n-1)d"], ["arithmetic-sum", "Tổng n số hạng đầu của cấp số cộng", "S_{n}=\\frac{n(u_{1}+u_{n})}{2}"], ["geometric-term", "Số hạng tổng quát của cấp số nhân", "u_{n}=u_{1}q^{n-1}"],
    ["geometric-sum", "Tổng n số hạng đầu của cấp số nhân", "S_{n}=\\frac{u_{1}(1-q^{n})}{1-q}\\ (q\\neq1)"], ["geometric-infinite", "Tổng cấp số nhân lùi vô hạn", "S=\\frac{u_{1}}{1-q}\\ (\\left|q\\right|<1)"],
  ]],
  [H, "Đại số", "Tổ hợp, xác suất", [
    ["combination", "Số tổ hợp", "\\mathrm{C}_{n}^{k}=\\frac{n!}{k!(n-k)!}"], ["arrangement", "Số chỉnh hợp", "\\mathrm{A}_{n}^{k}=\\frac{n!}{(n-k)!}"], ["binomial", "Nhị thức Newton", "(a+b)^{n}=\\sum_{k=0}^{n}\\mathrm{C}_{n}^{k}a^{n-k}b^{k}"],
    ["conditional", "Xác suất có điều kiện", "P(A\\mid B)=\\frac{P(AB)}{P(B)}"], ["bayes", "Công thức Bayes", "P(B\\mid A)=\\frac{P(B)P(A\\mid B)}{P(B)P(A\\mid B)+P(\\overline{B})P(A\\mid\\overline{B})}"],
  ]],
  [H, "Giải tích", "Giới hạn, đạo hàm", [
    ["derivative-def", "Định nghĩa đạo hàm", "f'(x_{0})=\\lim_{x\\to x_{0}}\\frac{f(x)-f(x_{0})}{x-x_{0}}"], ["limit-sin", "Giới hạn của sin x trên x", "\\lim_{x\\to0}\\frac{\\sin x}{x}=1"], ["derivative-product", "Đạo hàm của tích", "(uv)'=u'v+uv'"],
    ["derivative-quotient", "Đạo hàm của thương", "\\left(\\frac{u}{v}\\right)'=\\frac{u'v-uv'}{v^{2}}"], ["tangent", "Phương trình tiếp tuyến", "y=f'(x_{0})(x-x_{0})+f(x_{0})"],
  ]],
  [H, "Giải tích", "Nguyên hàm, tích phân", [
    ["antiderivative-power", "Nguyên hàm của lũy thừa", "\\int x^{\\alpha}\\,\\mathrm{d}x=\\frac{x^{\\alpha+1}}{\\alpha+1}+C\\ (\\alpha\\neq-1)"], ["newton-leibniz", "Công thức Newton – Leibniz", "\\int_{a}^{b}f(x)\\,\\mathrm{d}x=\\left.F(x)\\right|_{a}^{b}=F(b)-F(a)"],
    ["area-between", "Diện tích hình phẳng", "S=\\int_{a}^{b}\\left|f(x)-g(x)\\right|\\,\\mathrm{d}x"], ["revolution", "Thể tích khối tròn xoay", "V=\\pi\\int_{a}^{b}f^{2}(x)\\,\\mathrm{d}x"],
  ]],
  [H, "Hình học", "Tọa độ, vectơ", [
    ["distance-points", "Khoảng cách giữa hai điểm", "AB=\\sqrt{(x_{B}-x_{A})^{2}+(y_{B}-y_{A})^{2}+(z_{B}-z_{A})^{2}}"], ["plane-equation", "Phương trình mặt phẳng", "A(x-x_{0})+B(y-y_{0})+C(z-z_{0})=0"],
    ["line-parametric", "Phương trình tham số của đường thẳng", "\\begin{cases}x=x_{0}+at\\\\y=y_{0}+bt\\\\z=z_{0}+ct\\end{cases}(t\\in\\mathbb{R})"], ["sphere-equation", "Phương trình mặt cầu", "(x-a)^{2}+(y-b)^{2}+(z-c)^{2}=R^{2}"],
    ["point-plane", "Khoảng cách từ điểm đến mặt phẳng", "d(M,(P))=\\frac{\\left|Ax_{0}+By_{0}+Cz_{0}+D\\right|}{\\sqrt{A^{2}+B^{2}+C^{2}}}"],
    ["dot-product", "Góc giữa hai vectơ", "\\cos(\\vec{a},\\vec{b})=\\frac{\\vec{a}\\cdot\\vec{b}}{\\left|\\vec{a}\\right|\\cdot\\left|\\vec{b}\\right|}"],
  ]],
  [H, "Thống kê", "Số đặc trưng", [["mean", "Số trung bình của mẫu ghép nhóm", "\\overline{x}=\\frac{m_{1}x_{1}+\\cdots+m_{k}x_{k}}{n}"], ["variance", "Phương sai", "s^{2}=\\frac{1}{n}\\sum_{i=1}^{k}m_{i}(x_{i}-\\overline{x})^{2}"]]],

  [U, "Giải tích", "Chuỗi", [
    ["taylor", "Chuỗi Taylor", "f(x)=\\sum_{n=0}^{\\infty}\\frac{f^{(n)}(a)}{n!}(x-a)^{n}"], ["exp-series", "Khai triển của hàm mũ", "\\mathrm{e}^{x}=\\sum_{n=0}^{\\infty}\\frac{x^{n}}{n!}"], ["fourier", "Chuỗi Fourier", "f(x)=\\frac{a_{0}}{2}+\\sum_{n=1}^{\\infty}\\left(a_{n}\\cos nx+b_{n}\\sin nx\\right)"],
  ]],
  [U, "Giải tích", "Hàm nhiều biến", [
    ["total-differential", "Vi phân toàn phần", "\\mathrm{d}z=\\frac{\\partial z}{\\partial x}\\,\\mathrm{d}x+\\frac{\\partial z}{\\partial y}\\,\\mathrm{d}y"], ["polar", "Đổi sang tọa độ cực", "\\iint_{D}f(x,y)\\,\\mathrm{d}x\\,\\mathrm{d}y=\\iint_{D'}f(r\\cos\\varphi,r\\sin\\varphi)r\\,\\mathrm{d}r\\,\\mathrm{d}\\varphi"],
    ["green", "Công thức Green", "\\oint_{C}P\\,\\mathrm{d}x+Q\\,\\mathrm{d}y=\\iint_{D}\\left(\\frac{\\partial Q}{\\partial x}-\\frac{\\partial P}{\\partial y}\\right)\\mathrm{d}x\\,\\mathrm{d}y"],
    ["gauss", "Công thức Ostrogradsky – Gauss", "\\oiint_{S}\\vec{F}\\cdot\\vec{n}\\,\\mathrm{d}S=\\iiint_{V}\\nabla\\cdot\\vec{F}\\,\\mathrm{d}V"],
  ]],
  [U, "Giải tích", "Phương trình vi phân", [
    ["ode-linear", "Phương trình tuyến tính cấp một", "y'+p(x)y=q(x)"], ["ode-linear-solution", "Nghiệm của phương trình tuyến tính cấp một", "y=\\mathrm{e}^{-\\int p(x)\\,\\mathrm{d}x}\\left(\\int q(x)\\mathrm{e}^{\\int p(x)\\,\\mathrm{d}x}\\,\\mathrm{d}x+C\\right)"],
    ["heat", "Phương trình truyền nhiệt", "\\frac{\\partial u}{\\partial t}=a^{2}\\frac{\\partial^{2}u}{\\partial x^{2}}"],
  ]],
  [U, "Đại số tuyến tính", "Ma trận, định thức", [
    ["matrix-3", "Ma trận vuông cấp 3", "A=\\begin{pmatrix}a_{11}&a_{12}&a_{13}\\\\a_{21}&a_{22}&a_{23}\\\\a_{31}&a_{32}&a_{33}\\end{pmatrix}"],
    ["matrix-n", "Ma trận m × n", "A=\\begin{pmatrix}a_{11}&\\cdots&a_{1n}\\\\\\vdots&\\ddots&\\vdots\\\\a_{m1}&\\cdots&a_{mn}\\end{pmatrix}"],
    ["det-2", "Định thức cấp 2", "\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}=ad-bc"], ["inverse-2", "Ma trận nghịch đảo cấp 2", "A^{-1}=\\frac{1}{ad-bc}\\begin{pmatrix}d&-b\\\\-c&a\\end{pmatrix}"],
    ["eigen", "Phương trình đặc trưng", "\\det(A-\\lambda I)=0"], ["cramer", "Quy tắc Cramer", "x_{j}=\\frac{\\det A_{j}}{\\det A}"],
  ]],
  [U, "Xác suất thống kê", "Phân phối", [
    ["normal-density", "Mật độ phân phối chuẩn", "f(x)=\\frac{1}{\\sigma\\sqrt{2\\pi}}\\mathrm{e}^{-\\frac{(x-\\mu)^{2}}{2\\sigma^{2}}}"], ["poisson", "Phân phối Poisson", "P(X=k)=\\frac{\\lambda^{k}\\mathrm{e}^{-\\lambda}}{k!}"],
    ["expectation", "Kỳ vọng của biến liên tục", "E(X)=\\int_{-\\infty}^{+\\infty}xf(x)\\,\\mathrm{d}x"], ["confidence", "Khoảng tin cậy của trung bình", "\\overline{x}-z_{\\alpha/2}\\frac{\\sigma}{\\sqrt{n}}<\\mu<\\overline{x}+z_{\\alpha/2}\\frac{\\sigma}{\\sqrt{n}}"],
  ]],
  [U, "Toán rời rạc", "Logic, tập hợp", [
    ["de-morgan", "Luật De Morgan", "\\neg(p\\wedge q)\\equiv\\neg p\\vee\\neg q"], ["de-morgan-sets", "Luật De Morgan cho tập hợp", "\\overline{A\\cup B}=\\overline{A}\\cap\\overline{B}"], ["inclusion-exclusion", "Nguyên lí bù trừ", "\\left|A\\cup B\\right|=\\left|A\\right|+\\left|B\\right|-\\left|A\\cap B\\right|"],
    ["epsilon-delta", "Định nghĩa giới hạn", "\\forall\\varepsilon>0,\\exists\\delta>0:0<\\left|x-a\\right|<\\delta\\Rightarrow\\left|f(x)-L\\right|<\\varepsilon"],
  ]],
  [U, "Tối ưu hóa", "Quy hoạch", [
    ["linear-program", "Bài toán quy hoạch tuyến tính", "\\begin{cases}c^{\\mathsf{T}}x\\to\\min\\\\Ax\\le b\\\\x\\ge0\\end{cases}"], ["lagrange", "Hàm Lagrange", "L(x,\\lambda)=f(x)+\\sum_{i=1}^{m}\\lambda_{i}g_{i}(x)"], ["gradient-step", "Bước giảm gradient", "x_{k+1}=x_{k}-\\eta\\nabla f(x_{k})"],
  ]],
];

export const APP_FORMULAS: LibraryFormula[] = DATA.flatMap(([level, topic, chapter, rows]) =>
  rows.map(([id, name, latex]) => ({ key: `app:${id}`, name, latex, level, topic, chapter })));

/** Without accents or case, so that "dinh ly" finds "Định lí". */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase().replace(/\bly\b/g, "li");

export type LibraryFilter = { text?: string; level?: string; topic?: string };

/** Every word must be found somewhere in the name, topic, chapter, level or source. */
export function findFormulas<T extends Omit<LibraryFormula, "key">>(list: T[], { text = "", level, topic }: LibraryFilter): T[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  return list.filter((f) => {
    if ((level && f.level !== level) || (topic && f.topic !== topic)) return false;
    const where = plain(`${f.name} ${f.topic} ${f.chapter} ${LEVELS[f.level]} ${f.latex}`);
    return words.every((w) => where.includes(w));
  });
}
