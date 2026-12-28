// A graph's formula in x. Same grammar as the server's (DrawingSchema.cs); nothing is ever evaluated as code.
//   expr    = term { ("+" | "-") term }
//   term    = unary { ("*" | "/") unary | power }      a bare power is implicit multiplication: 2x, x sin(x)
//   unary   = "-" unary | power
//   power   = primary [ "^" unary ]
//   primary = number | "x" | "pi" | "e" | function "(" expr ")" | "(" expr ")"
export type Fn = (x: number) => number;

const FUNCTIONS = new Map<string, (v: number) => number>([
  ["sin", Math.sin], ["cos", Math.cos], ["tan", Math.tan], ["cot", (v) => 1 / Math.tan(v)], ["sqrt", Math.sqrt],
  ["abs", Math.abs], ["ln", Math.log], ["log", Math.log10], ["exp", Math.exp],
]);

/** Null for anything the grammar does not allow. */
export function compile(text: string): Fn | null {
  if (text.length > 200) return null;
  let at = 0;
  let depth = 0;
  const next = () => {
    while (text[at] === " ") at++;
    return text[at] ?? "";
  };
  const take = (c: string) => next() === c && ++at > 0;
  const word = (pattern: RegExp) => {
    pattern.lastIndex = at;
    const found = pattern.exec(text)?.[0] ?? "";
    at += found.length;
    return found;
  };

  const sum = (): Fn | null => {
    let left = term();
    while (left) {
      const plus = take("+");
      if (!plus && !take("-")) break;
      const a: Fn = left;
      const b = term();
      left = b && (plus ? (x) => a(x) + b(x) : (x) => a(x) - b(x));
    }
    return left;
  };
  const term = (): Fn | null => {
    let left = unary();
    while (left) {
      const a: Fn = left;
      let divide = false;
      let b: Fn | null;
      if (take("*")) b = unary();
      else if (take("/")) { divide = true; b = unary(); }
      else if (/^[(A-Za-z]/.test(next())) b = power();
      else break;
      const c: Fn | null = b;
      left = c && (divide ? (x) => a(x) / c(x) : (x) => a(x) * c(x));
    }
    return left;
  };
  const unary = (): Fn | null => {
    if (++depth > 50) return null;
    let result: Fn | null;
    if (take("-")) {
      const a = unary();
      result = a && ((x) => -a(x));
    } else result = power();
    depth--;
    return result;
  };
  const power = (): Fn | null => {
    const base = primary();
    if (!base || !take("^")) return base;
    const raised = unary();
    return raised && ((x) => Math.pow(base(x), raised(x)));
  };
  const group = (): Fn | null => {
    const inner = sum();
    return inner && take(")") ? inner : null;
  };
  const primary = (): Fn | null => {
    if (take("(")) return group();
    if (/^[0-9]/.test(next())) {
      const number = word(/[0-9]+(\.[0-9]+)?/y);
      if (text[at] === ".") return null;
      const value = Number(number);
      return () => value;
    }
    const name = word(/[A-Za-z]+/y);
    if (name === "x") return (x) => x;
    if (name === "pi") return () => Math.PI;
    if (name === "e") return () => Math.E;
    const apply = FUNCTIONS.get(name);
    if (!apply || !take("(")) return null;
    const inner = group();
    return inner && ((x) => apply(inner(x)));
  };

  const result = sum();
  return result && next() === "" && at === text.length ? result : null;
}
