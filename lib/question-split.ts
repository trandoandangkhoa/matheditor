// The lines of a Word file as questions: "Câu 1.", options A to D, statements a) to d), answers and solutions, the way
// Vietnamese tests are written. What is unclear stays for the teacher to decide. Plain functions: node:test loads them.
import { acceptedAnswers } from "./answers.ts";
import { isBlank, withoutUrls, type Block } from "./blocks.ts";
import { toBlocks, type Run, type WordLine, type WordPicture } from "./docx-read.ts";
import type { AnswerKey, QuestionContent } from "./types.ts";

export type Found = {
  number: number;
  type: string;
  score?: number;
  /** "NB", "TH"… written beside the number. */
  level?: string;
  stem: Block[];
  options: { blocks: Block[]; correct: boolean }[];
  /** `truth` is null while nobody has said it. */
  statements: { blocks: Block[]; truth: boolean | null }[];
  accepted: string[];
  solution: Block[];
  guide: Block[];
  reference: Block[];
  /** What the file says twice, in two ways. */
  doubts: string[];
  /** Lines a), b)… may be statements to judge or steps of an essay: the other way to read them. */
  other?: Pick<Found, "stem" | "statements">;
};
export type Split = { questions: Found[]; pictures: WordPicture[]; /** How many answers of the key found no question. */ strayAnswers: number };

type Text = Extract<WordLine, { kind: "text" }>;
type Kind = "CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "ESSAY" | undefined;

const LETTERS = "ABCDEFGH";
/** Stands for a formula or a picture among the letters of a line. */
const THING = "\ufffc";
const textOf = (runs: Run[]) => runs.map((r) => ("v" in r ? r.v : THING)).join("");
const lineText = (line: WordLine) => (line.kind === "text" ? textOf(line.runs) : "");
const blankLine = (line: WordLine) => line.kind === "text" && !lineText(line).trim();

/** Part of a line, by places in its text. */
function cut(line: Text, from: number, to = Infinity): Text {
  let at = 0;
  const runs = line.runs.flatMap((run): Run[] => {
    const length = "v" in run ? run.v.length : 1;
    const [a, b] = [Math.max(from - at, 0), Math.min(to - at, length)];
    at += length;
    return a >= b ? [] : "v" in run ? [{ ...run, v: run.v.slice(a, b) }] : [run];
  });
  return { ...line, runs, ...(from > 0 ? { label: undefined, bullet: undefined } : {}) };
}
const styleAt = (line: Text, place: number) => {
  const [run] = cut(line, place, place + 1).runs;
  return { hot: !!run?.hot, strong: !!run?.hot || run?.t === "bold" || (run?.t === "text" && !!run.marks?.includes("bold")) };
};

// Spaces of every kind count as \s; "Câu 1 và câu 2" is no question, "Câu 1." and "Câu 1 (0,5 điểm)" are.
const QUESTION = /^\s*(?:Câu|Bài)\s*(?:hỏi\s+|tập\s+|số\s+)?(\d{1,3})\s*(?:[.:)\]/]+|(?=[([\ufffc])|$)\s*/i;
/** After the letter of an option: "A.", "A)" or "A/ ". */
const AFTER = "\\s*(?:[.)]|\\/(?=\\s))";
const PLAIN_NUMBER = /^\s*(\d{1,3})\s*[.)]\s+/;
const PART = /^\s*(?:PHẦN\s+(?:[IVX]+|\d+)\b|(?:[IVX]+|[A-D])\s*[.\-–)]\s*(?:PHẦN\s+)?(?:TRẮC NGHIỆM|TỰ LUẬN|TRẢ LỜI NGẮN|ĐÚNG\s*[-–/]?\s*SAI)|(?:PHẦN\s+)?(?:TRẮC NGHIỆM|TỰ LUẬN)\s*(?:[:(.]|$))/i;
const END = /^[\s\-–—_.*=]*HẾT[\s\-–—_.*=]*$/;
const KEY = /^\s*(?:BẢNG\s+ĐÁP ÁN|ĐÁP ÁN\s+(?:VÀ|-|–|\+)\s|ĐÁP ÁN(?:\s+(?:THAM KHẢO|CHI TIẾT|ĐỀ[^:]*))?\s*:?\s*$|HƯỚNG DẪN CHẤM\s*$)/i;
/** Heads one solution, or all of them: what follows decides. */
const MAYBE_KEY = /^\s*(?:HƯỚNG DẪN GIẢI|LỜI GIẢI)(?:\s+(?:CHI TIẾT|THAM KHẢO))?\s*:?\s*$/i;
const SOLUTION = /^\s*(?:(?:Lời giải|Hướng dẫn giải)(?:\s+(?:chi tiết|tham khảo))?\s*[:.]?|(?:Giải|Hướng dẫn|HDG?)\s*(?::|\.?\s*$))\s*/i;
const GUIDE = /^\s*Hướng dẫn chấm\s*[:.]?\s*/i;
const REFERENCE = /^\s*Bài giải mẫu\s*[:.]?\s*/i;
const ANSWER = /^[\s=>⇒→➔*–-]*(?:(?:Đáp án|Đáp số|ĐS|ĐA|Kết quả|Trả lời)(?:\s+đúng)?(?:\s+là)?\s*[:.]\s*|(?:Đáp án|Chọn)(?:\s+đúng)?(?:\s+là)?(?:\s+(?:đáp án|phương án))?\s*:?\s*(?=[A-H](?:[\s.,;]|$)))/i;
const MARKED = /^\s*(?:(?:Câu|Bài)\s*\d+\s*[.:)]|[A-Ha-h]\s*(?:[.)]|\/\s)|Lời giải|Hướng dẫn|Đáp án|Đáp số|Trả lời\s*:|Chọn\s+[A-D]\b)/;
const POINTS = /^\s*[([]\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)\s*[)\]]\s*[.:]?\s*/i;
const LEVEL = /^\s*[([]\s*(NB|TH|VDC?|Nhận biết|Thông hiểu|Vận dụng(?: cao)?|Mức(?:\s+độ)?\s*\d|\d[DHGXT]\d[\w.-]*)\s*[)\]]\s*[.:]?\s*/i;
const TRUTH = /\s*[([]\s*(Đúng|Sai|Đ|S)\s*[)\]]\s*[.;]?\s*$/i;

const kindOf = (text: string): Kind =>
  /đúng\s*[-–/,]?\s*(?:hoặc\s+|hay\s+)?sai/i.test(text) ? "TRUE_FALSE" : /trả lời ngắn|điền/i.test(text) ? "SHORT_ANSWER" : /tự luận/i.test(text) ? "ESSAY" : /trắc nghiệm|nhiều (?:lựa chọn|phương án)/i.test(text) ? "CHOICE" : undefined;

/** Where "B.", "C." … stand in a line, the next letter first. */
function markers(line: Text, from: number, letters: string) {
  const text = textOf(line.runs);
  const found: { at: number; end: number }[] = [];
  for (let at = 0, n = from; n < letters.length; n++) {
    const mark = new RegExp(`(^|[\\s${THING}])(${letters[n]}${AFTER})`, "g");
    mark.lastIndex = Math.max(at - 1, 0);
    let hit: { at: number; end: number } | undefined;
    for (let m = mark.exec(text); m && !hit; m = mark.exec(text)) {
      const place = m.index + m[1].length;
      // "đi qua điểm B. " is no option: inside a line the letter stands apart, in bold or after a gap,
      // or the letters after it follow too.
      const before = text.slice(0, place);
      const rest = letters.slice(n + 1, Math.max(n + 1, 4));
      const row = rest !== "" && [...rest].every((l) => new RegExp(`[\\s${THING}]${l}${AFTER}`).test(text.slice(place)));
      if (!before.trim() || /(?:\t|\s{2,})$/.test(before) || (n > 0 && styleAt(line, place).strong) || (n > from && found.length > 0 && letters[n] === "D") || row) hit = { at: place, end: m.index + m[0].length };
    }
    if (!hit) break;
    found.push(hit);
    at = hit.end;
  }
  return found;
}

/** Everything written in it is underlined or coloured. */
const allHot = (line: Text) => {
  const letters = line.runs.filter((r) => "v" in r && r.v.trim());
  return letters.length > 0 && letters.every((r) => r.hot);
};

/** Label of automatic numbering that is a mark of ours becomes text; tables that only place things are taken apart. */
function flatten(lines: WordLine[]): WordLine[] {
  return lines.flatMap((line): WordLine[] => {
    if (line.kind === "table") {
      const cells = line.rows.flat();
      const starts = cells.filter((cell) => cell.some((l) => l.kind === "text" && QUESTION.test((l.label ?? "") + " " + textOf(l.runs)) && textOf(l.runs).length > 12)).length;
      const options = cells.filter((cell) => cell[0]?.kind === "text" && /^\s*[A-H]\s*(?:[.)]|\/\s)/.test((cell[0].label ?? "") + textOf(cell[0].runs))).length;
      return options >= 2 || (starts > 0 && !keyRows(line).length) ? flatten(cells.flat()) : [line];
    }
    const named = line.label && /^(?:(?:Câu|Bài)\s*\d+\s*[.:)]?|[A-Ha-h]\s*[.)])\s*$/i.test(line.label);
    let rest: Text = named ? { ...line, label: undefined, runs: [{ t: "text", ...(allHot(line) ? { hot: true as const } : {}), v: `${line.label!.trim().replace(/^((?:Câu|Bài)\s*\d+)$/i, "$1.")} ` }, ...line.runs] } : line;
    // Lines broken with Shift+Enter count as lines where one of our marks follows.
    const out: Text[] = [];
    for (let text = textOf(rest.runs), at = text.indexOf("\n"); at >= 0; ) {
      if (MARKED.test(text.slice(at + 1))) {
        out.push(cut(rest, 0, at));
        rest = cut(rest, at + 1);
        text = textOf(rest.runs);
        at = text.indexOf("\n");
      } else at = text.indexOf("\n", at + 1);
    }
    return [...out, rest];
  });
}

/** Pairs of number and answer in the table of a key, in rows or in columns. */
function keyRows(table: Extract<WordLine, { kind: "table" }>): [number, string][] {
  const rows = table.rows.map((r) => r.map((cell) => cell.map((l) => (l.kind === "text" ? l.runs.map((x) => ("v" in x ? x.v : x.t === "math" ? x.latex : "")).join("") : "")).join(" ").trim()));
  const number = (cell: string | undefined) => (/^(?:Câu\s*)?(\d{1,3})\s*[.:)]?$/i.exec(cell ?? "") ?? [])[1];
  const out: [number, string][] = [];
  for (let r = 0; r < rows.length; r++) {
    // Statements to judge, one in each cell: "Câu 1 | a) Đ | b) S", or one row for each letter under the numbers.
    const truth = (cell: string) => /^(?:[a-h]\s*[.):]?\s*)?(?:Đúng|Sai|Đ|S)$/i.test(cell);
    const [head, ...judged] = rows[r].filter(Boolean);
    if (number(head) && judged.length >= 2 && judged.every(truth)) {
      out.push([Number(number(head)), judged.join("; ")]);
      continue;
    }
    let deep = 0;
    while (new RegExp(`^${"abcdefgh"[deep]}\\s*[.):]?$`, "i").test(rows[r + 1 + deep]?.[0] ?? "")) deep++;
    if (deep >= 2 && rows[r].slice(1).some(number)) {
      rows[r].forEach((cell, c) => c && number(cell) && out.push([Number(number(cell)), rows.slice(r + 1, r + 1 + deep).map((x) => x[c] ?? "").join("; ")]));
      r += deep;
      continue;
    }
    const packed = rows[r].map((c) => /^(\d{1,3})\s*[.\-–:)]?\s*([A-D])$/.exec(c));
    if (packed.filter(Boolean).length >= 2) {
      packed.forEach((m) => m && out.push([Number(m[1]), m[2]]));
      continue;
    }
    const numbers = rows[r].map(number);
    const counted = numbers.filter(Boolean).map(Number);
    if (counted.length >= 2 && counted.every((n, i) => i === 0 || n === counted[i - 1] + 1) && rows[r + 1]) {
      numbers.forEach((n, c) => n && rows[r + 1][c] && out.push([Number(n), rows[r + 1][c]]));
      r++;
      continue;
    }
    for (let c = 0; c + 1 < rows[r].length; c += 2) if (numbers[c] && rows[r][c + 1]) out.push([Number(numbers[c]), rows[r][c + 1]]);
  }
  return out;
}

type Raw = {
  stem: WordLine[]; whole: WordLine[];
  options: { lines: WordLine[]; hot: boolean }[];
  statements: { lines: WordLine[]; hot: boolean; truth: boolean | null }[];
  solution: WordLine[]; guide: WordLine[]; reference: WordLine[];
  answer?: string; asked: boolean; score?: number; level?: string;
};

const written = (runs: Run[]) => runs.map((r) => ("v" in r ? r.v : r.t === "math" ? r.latex : "")).join("").trim();

/** One question: its lines go to the text, the options, the statements, the solution. */
function read(lines: WordLine[]): Raw {
  const raw: Raw = { stem: [], whole: [], options: [], statements: [], solution: [], guide: [], reference: [], asked: false };
  let into: "stem" | "options" | "statements" | "solution" | "guide" | "reference" = "stem";
  const put = (line: WordLine) => {
    if (into === "options" || into === "statements") raw[into].at(-1)!.lines.push(line);
    else raw[into].push(line);
    if (into === "stem" || into === "statements") raw.whole.push(line);
  };
  lines.forEach((line, index) => {
    if (line.kind === "table") return put(line);
    let rest = line;
    if (index === 0) {
      for (let n = 0; n < 2; n++) {
        const points = POINTS.exec(textOf(rest.runs));
        const level = points ? null : LEVEL.exec(textOf(rest.runs));
        if (points) raw.score = Number(points[1].replace(",", "."));
        if (level) raw.level = level[1];
        rest = cut(rest, (points ?? level)?.[0].length ?? 0);
      }
    }
    const heads = [[GUIDE, "guide"], [REFERENCE, "reference"], [SOLUTION, "solution"]] as const;
    for (const [pattern, where] of heads) {
      const head = pattern.exec(textOf(rest.runs));
      if (!head) continue;
      into = where;
      rest = cut(rest, head[0].length);
      break;
    }
    const text = textOf(rest.runs);
    const said = ANSWER.exec(text);
    if (into === "solution" || into === "guide" || into === "reference") {
      const chosen = /(?:^|[\s.])(?:Chọn|Đáp án)(?:\s+đúng)?(?:\s+là)?(?:\s+(?:đáp án|phương án))?\s*:?\s*([A-H])\s*\.?\s*$/i.exec(text) ?? /^\s*Chọn\s+(?:đáp án\s+|phương án\s+)?([A-H])\b/i.exec(text);
      if (chosen && into === "solution") raw.answer ??= chosen[1].toUpperCase();
      return put(rest);
    }
    if (said) {
      const value = written(cut(rest, said[0].length).runs).replace(/^[\s….·_]+|[\s….·_]+$/g, "");
      if (value) raw.answer ??= value;
      raw.asked = true;
      return;
    }
    if (!raw.statements.length) {
      const marks = markers(rest, raw.options.length, LETTERS);
      if (marks.length) {
        if (marks[0].at > 0) put(cut(rest, 0, marks[0].at));
        into = "options";
        marks.forEach((m, i) => {
          const own = cut(rest, m.end, marks[i + 1]?.at);
          raw.options.push({ hot: styleAt(rest, m.at).hot || allHot(own), lines: [own] });
        });
        return;
      }
    }
    if (!raw.options.length) {
      const marks = markers(rest, raw.statements.length, LETTERS.toLowerCase());
      if (marks.length && !text.slice(0, marks[0].at).trim()) {
        into = "statements";
        raw.whole.push(rest);
        marks.forEach((m, i) => {
          let own = cut(rest, m.end, marks[i + 1]?.at);
          const truth = TRUTH.exec(textOf(own.runs));
          if (truth) own = cut(own, 0, truth.index);
          raw.statements.push({ hot: styleAt(rest, m.at).hot, truth: truth ? /^đ/i.test(truth[1]) : null, lines: [own] });
        });
        return;
      }
    }
    put(rest);
  });
  return raw;
}

const lettersIn = (answer: string) => (/^[A-H](?:[\s,;]*[A-H])*\s*\.?$/.test(answer) ? [...new Set(answer.match(/[A-H]/g))] : null);
/** "a) Đúng; b) Sai", "ĐSĐS", "Đ - S - Đ - S". */
function truthsIn(answer: string): boolean[] | null {
  const named = [...answer.matchAll(/[a-h]\s*[).:-]\s*(Đúng|Sai|Đ|S)(?![\p{L}])/giu)];
  if (named.length) return named.map((m) => /^đ/i.test(m[1]));
  const bare = answer.replace(/Đúng/gi, "Đ").replace(/Sai/gi, "S").replace(/[\s,;\-–]/g, "");
  return /^[ĐS]{2,8}$/i.test(bare) ? [...bare].map((c) => /đ/i.test(c)) : null;
}

/** An underlined or coloured line meant "right answer": the underline has done its work. */
const unmarked = (lines: WordLine[], hot: boolean) => lines.map((line): WordLine => {
  if (!hot || line.kind !== "text") return line;
  const letters = line.runs.filter((r) => "v" in r && r.v.trim());
  if (!letters.every((r) => r.t === "text" && r.marks?.includes("underline"))) return line;
  return { ...line, runs: line.runs.map((r): Run => {
    if (r.t !== "text" || !r.marks) return r;
    const marks = r.marks.filter((m) => m !== "underline");
    return marks.join() === "bold" ? { t: "bold", v: r.v } : { t: "text", v: r.v, ...(marks.length ? { marks } : {}) };
  }) };
});

type Chunk = { number: number; part: number; kind: Kind; lines: WordLine[] };

/** The key's word on a question, and what the question itself shows. */
function settle(question: Found, answer: string, from: "own" | "key") {
  const say = (differs: boolean) => differs && question.doubts.push(from === "key" ? "Bảng đáp án khác với phương án được đánh dấu trong đề. Đang dùng bảng đáp án." : "Đáp án ghi trong đề khác với phương án được đánh dấu. Đang dùng đáp án được ghi.");
  if (question.options.length) {
    const right = lettersIn(answer.toUpperCase());
    if (!right || right.some((l) => LETTERS.indexOf(l) >= question.options.length)) return false;
    say(question.options.some((o) => o.correct) && question.options.some((o, i) => o.correct !== right.includes(LETTERS[i])));
    question.options.forEach((o, i) => (o.correct = right.includes(LETTERS[i])));
    if (right.length > 1) question.type = "MULTIPLE_CHOICE";
    return true;
  }
  if (question.statements.length) {
    const truths = truthsIn(answer);
    if (!truths || truths.length !== question.statements.length) return false;
    say(question.statements.some((s, i) => s.truth !== null && s.truth !== truths[i]));
    question.statements.forEach((s, i) => (s.truth = truths[i]));
    return true;
  }
  const values = answer.split(/\s*;\s*/).map((v) => v.replace(/\{,\}/g, ",").trim()).filter(Boolean);
  if (!values.length) return false;
  question.accepted = values;
  if (question.type === "ESSAY") question.type = "SHORT_ANSWER";
  return true;
}

export function splitQuestions(source: WordLine[]): Split {
  const pictures: WordPicture[] = [];
  const blocks = (lines: WordLine[]) => toBlocks(lines, pictures);
  const lines = flatten(source);
  const numberOf = (line: WordLine, pattern: RegExp) => (line.kind === "text" ? pattern.exec(`${line.label ? `${line.label} ` : ""}${textOf(line.runs)}`) : null);
  // Without a single "Câu 1.", numbers alone may do, when options follow them.
  const pattern = lines.some((l) => numberOf(l, QUESTION)) ? QUESTION : lines.some((l) => l.kind === "text" && /^\s*A\s*[.)]/.test(textOf(l.runs))) ? PLAIN_NUMBER : QUESTION;

  const asked: Chunk[] = [];
  const keys: Chunk[] = [];
  const pairs: { part: number; number: number; answer: string }[] = [];
  let [part, inKey, kind, open]: [number, boolean, Kind, Chunk | null] = [0, false, undefined, null];
  /** A heading says what the questions under it are; the lines right after it may say it better. */
  let heading = false;
  lines.forEach((line, i) => {
    const text = lineText(line).normalize("NFC");
    const start = numberOf(line, pattern);
    if (!start) {
      const next = () => lines.slice(i + 1).map((l) => numberOf(l, pattern)).find(Boolean);
      const turns = !inKey && (KEY.test(text) || (MAYBE_KEY.test(text) && (open?.number ?? 0) > 1 && Number(next()?.[1]) === 1));
      if (turns) {
        [inKey, part, open, kind] = [true, 0, null, undefined];
        return;
      }
      if (PART.test(text)) {
        [part, open, kind, heading] = [part + 1, null, kindOf(text), true];
        return;
      }
      if (END.test(text.trim())) {
        open = null;
        return;
      }
      if (inKey && line.kind === "table") {
        const found = keyRows(line);
        if (found.length) return void pairs.push(...found.map(([number, answer]) => ({ part, number, answer })));
      }
      if (inKey && line.kind === "text") {
        const row = [...text.matchAll(/(?:Câu\s*)?(\d{1,3})\s*[.\-–:)]?\s*([A-D])(?=[\s,;.|]|$)/g)];
        if (row.length >= 2 && !text.replace(/(?:Câu\s*)?(\d{1,3})\s*[.\-–:)]?\s*([A-D])(?=[\s,;.|]|$)/g, "").replace(/[\s,;.|]/g, "")) return void pairs.push(...row.map((m) => ({ part, number: Number(m[1]), answer: m[2] })));
      }
      if (open) open.lines.push(line);
      else if (heading) kind = kindOf(text) ?? kind;
      return;
    }
    heading = false;
    const first = line as Text;
    const skipped = start[0].length - (first.label ? first.label.length + 1 : 0);
    // "1.A 2.B 3.C" starts like a question.
    const row = inKey ? [...text.matchAll(/(?:Câu\s*)?(\d{1,3})\s*[.\-–:)]?\s*([A-D])(?=[\s,;.|]|$)/g)] : [];
    if (row.length >= 2) return void pairs.push(...row.map((m) => ({ part, number: Number(m[1]), answer: m[2] })));
    open = { number: Number(start[1]), part, kind, lines: [{ ...cut(first, Math.max(skipped, 0)), label: undefined, bullet: undefined }] };
    (inKey ? keys : asked).push(open);
  });

  /** Whether the key judges the statements of this question one by one. */
  const judged = (chunk: Chunk, count: number) =>
    [...pairs.map((p) => ({ ...p, text: p.answer })), ...keys.map((k) => ({ ...k, text: written((k.lines[0] as Text).runs) }))].some((k) => k.number === chunk.number && truthsIn(k.text)?.length === count);

  const questions = asked.map((chunk): Found & { part: number } => {
    const raw = read(chunk.lines);
    const stemText = raw.stem.map(lineText).join(" ");
    const options = raw.options.length >= 2 ? raw.options : [];
    const hot = options.filter((o) => o.hot).length;
    const inTruth = (raw.answer && truthsIn(raw.answer)) || raw.statements.some((s) => s.truth !== null) || judged(chunk, raw.statements.length) || chunk.kind === "TRUE_FALSE" || (chunk.kind === undefined && kindOf(stemText) === "TRUE_FALSE");
    const statements = !options.length && raw.statements.length >= 2 && inTruth ? raw.statements : [];
    const hotStatements = statements.some((s) => s.hot);
    const question: Found & { part: number } = {
      part: chunk.part, number: chunk.number, score: raw.score, ...(raw.level ? { level: raw.level } : {}),
      type: options.length ? "SINGLE_CHOICE" : statements.length ? "TRUE_FALSE" : raw.asked || chunk.kind === "SHORT_ANSWER" ? "SHORT_ANSWER" : "ESSAY",
      stem: blocks(statements.length || options.length ? raw.stem : raw.whole.length ? [...raw.whole, ...raw.options.flatMap((o) => o.lines)] : raw.stem),
      options: options.map((o) => ({ blocks: blocks(unmarked(o.lines, o.hot)), correct: o.hot && hot < options.length })),
      statements: statements.map((s) => ({ blocks: blocks(unmarked(s.lines, s.hot)), truth: s.truth ?? (hotStatements ? s.hot : null) })),
      accepted: [], solution: blocks(raw.solution), guide: blocks(raw.guide), reference: blocks(raw.reference), doubts: [],
    };
    if (!options.length && raw.statements.length >= 2) {
      question.other = statements.length ? { stem: blocks(raw.whole), statements: [] }
        : { stem: blocks(raw.stem), statements: raw.statements.map((s) => ({ blocks: blocks(unmarked(s.lines, s.hot)), truth: s.truth })) };
    }
    if (hot > 1 && hot < options.length) question.type = "MULTIPLE_CHOICE";
    if (raw.answer) settle(question, raw.answer, "own");
    return question;
  });

  let strayAnswers = 0;
  const answered = new Set<Found>();
  /** Numbers start again in each part: the same part first, else the first of that number still waiting. */
  const target = (number: number, at: number) => {
    const same = questions.filter((q) => q.number === number);
    return same.find((q) => q.part === at) ?? same.find((q) => !answered.has(q)) ?? same[0];
  };
  for (const { number, part: at, answer } of pairs) {
    const question = target(number, at);
    if (!question || !settle(question, answer, "key")) strayAnswers++;
    else answered.add(question);
  }
  const worked = new Set<Found>();
  for (const chunk of keys) {
    const question = target(chunk.number, chunk.part) as Found | undefined;
    if (!question) {
      strayAnswers++;
      continue;
    }
    answered.add(question);
    const raw = read(chunk.lines);
    // The answer may stand right after the number: "Câu 1. B", "Câu 2. a) Đúng; b) Sai".
    const line = chunk.lines[0] as Text;
    const first = written(line.runs);
    const short = question.type === "SHORT_ANSWER" || question.type === "FILL_IN";
    const direct = question.options.length ? lettersIn(first) : question.statements.length ? truthsIn(first) : short && first.length <= 60 && !SOLUTION.test(first) && !ANSWER.test(first);
    const answer = direct ? first : raw.answer;
    if (answer) settle(question, answer, "key");
    if (worked.has(question)) continue;
    worked.add(question);
    const body = direct ? read(chunk.lines.slice(1)) : raw;
    // A key that repeats the question, or heads its solution, is taken from there; else all of it is the solution.
    const solution = body.solution.length ? body.solution : raw.options.length >= 2 ? [] : body.whole;
    if (solution.some((l) => !blankLine(l))) question.solution = blocks(solution);
    if (body.guide.length) question.guide = blocks(body.guide);
    if (body.reference.length) question.reference = blocks(body.reference);
  }
  return { questions: questions.map(({ part: _, ...q }) => (void _, q)), pictures, strayAnswers };
}

const isNumber = (value: string) => /^[-+−]?\d+(?:[.,]\d+)?$/.test(value.trim());

/** What the API stores of a question. */
export function toStored(q: Found): { content: QuestionContent; answer_key: AnswerKey } {
  const filled = (blocks: Block[]) => (isBlank(blocks) ? [] : blocks);
  const content: QuestionContent = { schema_version: 1, blocks: filled(q.stem) };
  const key: AnswerKey = {};
  if (q.type === "SINGLE_CHOICE" || q.type === "MULTIPLE_CHOICE") {
    content.options = q.options.map((o, i) => ({ key: LETTERS[i], blocks: filled(o.blocks) }));
    key.correct_option_keys = q.options.flatMap((o, i) => (o.correct ? [LETTERS[i]] : []));
  } else if (q.type === "TRUE_FALSE") {
    content.statements = q.statements.map((s, i) => ({ key: LETTERS[i].toLowerCase(), blocks: filled(s.blocks) }));
    key.statement_truth = Object.fromEntries(q.statements.map((s, i) => [LETTERS[i].toLowerCase(), !!s.truth]));
  } else if (q.type === "SHORT_ANSWER") {
    key.accepted_answers = acceptedAnswers(q.accepted.map((text) => {
      const [, value, tolerance] = /^(.*?)\s*\(sai số\s+([\d.,]+)\)$/.exec(text) ?? [text, text];
      // The server reads a number with a decimal point only.
      return isNumber(value) ? { value: value.replace("−", "-").replace(",", "."), match: "NUMERIC", tolerance } : { value, match: "NORMALIZED_TEXT", tolerance };
    }));
  } else {
    if (filled(q.guide).length) key.grading_guide_blocks = q.guide;
    if (filled(q.reference).length) key.reference_solution_blocks = q.reference;
  }
  if (filled(q.solution).length) key.solution_blocks = q.solution;
  return withoutUrls({ content, answer_key: key });
}

/** What the teacher still has to say before this question can be saved. */
export function lacking(q: Found): string[] {
  const out: string[] = [];
  if (isBlank(q.stem)) out.push("Đề bài đang trống.");
  if (q.type === "SINGLE_CHOICE" || q.type === "MULTIPLE_CHOICE") {
    if (q.options.length < 2) out.push("Cần ít nhất hai phương án.");
    q.options.forEach((o, i) => isBlank(o.blocks) && out.push(`Phương án ${LETTERS[i]} đang trống.`));
    const right = q.options.filter((o) => o.correct).length;
    if (!right) out.push("Chưa chọn đáp án đúng.");
    if (right > 1 && q.type === "SINGLE_CHOICE") out.push("Loại câu này chỉ có một đáp án đúng.");
  } else if (q.type === "TRUE_FALSE") {
    if (!q.statements.length) out.push("Chưa có ý nào để chọn đúng hay sai.");
    q.statements.forEach((s, i) => {
      const name = `Ý ${LETTERS[i].toLowerCase()}`;
      if (isBlank(s.blocks)) out.push(`${name} đang trống.`);
      if (s.truth === null) out.push(`${name} chưa chọn Đúng hay Sai.`);
    });
  } else if (q.type === "SHORT_ANSWER" && !q.accepted.some((a) => a.trim())) out.push("Chưa nhập đáp án.");
  return out;
}

/** The types a question can become without losing what was read. */
export const possibleTypes = (q: Found) =>
  q.options.length ? ["SINGLE_CHOICE", "MULTIPLE_CHOICE"] : [...(q.statements.length || q.other ? ["TRUE_FALSE"] : []), ...(q.statements.length && !q.other ? [] : ["SHORT_ANSWER", "ESSAY"])];

/** The question as another type; lines a), b)… move between its text and its statements. */
export function asType(q: Found, type: string): Found {
  const turn = q.other && (type === "TRUE_FALSE") !== (q.type === "TRUE_FALSE");
  return turn ? { ...q, type, stem: q.other!.stem, statements: q.other!.statements, other: { stem: q.stem, statements: q.statements } } : { ...q, type };
}
