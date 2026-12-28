// The browser's part of taking a Word file in: its pictures are drawn, shown, and uploaded when a question is saved.
import { api, ApiError } from "./api";
import type { Block } from "./blocks";
import { PENDING, readDocx, wordNotes, type WordPicture } from "./docx-read";
import { splitQuestions, toStored, type Found } from "./question-split";
import { uploadDrawing, uploadPicture } from "./upload-picture";

export type Imported = { questions: Found[]; pictures: Map<string, Blob>; notes: string[] };
export type About = { subject_id: string; grade_level_id: string; cognitive_level_code: string | null; default_score: number; tags: string[] };

const LONGEST_SIDE = 2560;
const NO_PICTURE = "[hình chưa đọc được]";

/** Redrawn with its cut edges gone: what was cropped away in Word may be private, and so may be what a file says of itself. */
async function draw(bytes: Uint8Array, crop: WordPicture["crop"]): Promise<Blob | null> {
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  let image: ImageBitmap;
  try {
    // Without a type the browser looks at the bytes. Word's own formats (WMF, EMF) are refused here.
    image = await createImageBitmap(new Blob([bytes as BlobPart]));
  } catch {
    return null;
  }
  const { left, top, right, bottom } = crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
  const [width, height] = [image.width * (1 - left - right), image.height * (1 - top - bottom)];
  const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d")!;
  if (jpeg) {
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(image, image.width * left, image.height * top, width, height, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve) => canvas.toBlob(resolve, jpeg ? "image/jpeg" : "image/png", 0.92));
}

/** Every block list of a question, changed in one way. */
const everywhere = (q: Found, change: (blocks: Block[]) => Block[]): Found => ({
  ...q,
  stem: change(q.stem), solution: change(q.solution), guide: change(q.guide), reference: change(q.reference),
  options: q.options.map((o) => ({ ...o, blocks: change(o.blocks) })),
  statements: q.statements.map((s) => ({ ...s, blocks: change(s.blocks) })),
  ...(q.other ? { other: { stem: change(q.other.stem), statements: q.other.statements.map((s) => ({ ...s, blocks: change(s.blocks) })) } } : {}),
});

export async function readWord(file: File): Promise<Imported> {
  const word = await readDocx(new Uint8Array(await file.arrayBuffer()));
  const { questions, pictures: wanted, strayAnswers } = splitQuestions(word.lines);
  const pictures = new Map<string, Blob>();
  // The same picture may stand in two places: it is drawn once.
  const drawn = new Map<string, Promise<Blob | null>>();
  const lost = new Set<string>();
  for (const [i, { part, crop }] of wanted.entries()) {
    const key = JSON.stringify([part, crop]);
    if (!drawn.has(key)) drawn.set(key, draw(word.media.get(part)!, crop));
    const blob = await drawn.get(key)!;
    if (blob) pictures.set(PENDING + i, blob);
    else lost.add(part);
  }
  const notes = wordNotes(word.report);
  if (lost.size) notes.push(`${lost.size} hình có định dạng trình duyệt không đọc được (WMF, EMF). Chỗ đó đang ghi "${NO_PICTURE}". Hãy chụp hình đó rồi chèn lại.`);
  if (strayAnswers) notes.push(`${strayAnswers} đáp án trong bảng đáp án không khớp với câu nào.`);
  return {
    pictures, notes,
    questions: questions.map((q) => everywhere(q, (blocks) => blocks.map((b): Block => {
      if (b.type !== "image") return b;
      if (!pictures.has(b.file_id)) return { type: "text", segments: [{ t: "text", v: NO_PICTURE }] };
      return b.alt.trim() ? b : { ...b, alt: `Hình của câu ${q.number}` };
    }))),
  };
}

/** The question with pictures to look at: `urls` by file id. */
export const withUrls = (blocks: Block[], urls: Map<string, string>) => blocks.map((b) => (b.type === "image" && urls.has(b.file_id) ? { ...b, url: urls.get(b.file_id) } : b));

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The server takes only so many uploads a minute: then it says how long to wait, and the import goes on after that. */
async function patient<T>(work: () => Promise<T>, waiting: (seconds: number) => void): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 429 || tries >= 4) throw error;
      const seconds = Math.min(Math.max(Number(error.body.retry_after) || 15, 1), 60);
      waiting(seconds);
      await wait(seconds * 1000);
      waiting(0);
    }
  }
}

/** The connection broke while the question itself was being made: it may be there or not. */
export class Unsure extends Error {}

/** Saves one question as a draft. `sent` remembers uploaded pictures, so that a second try does not send them again. */
export async function saveFound(q: Found, about: About, pictures: Map<string, Blob>, sent: Map<Blob, string>, waiting: (seconds: number) => void): Promise<string> {
  const stored = toStored(q);
  const ids = new Set([...JSON.stringify(stored).matchAll(new RegExp(`"file_id":"(${PENDING}\\d+)"`, "g"))].map((m) => m[1]));
  for (const id of ids) {
    const blob = pictures.get(id)!;
    if (!sent.has(blob)) sent.set(blob, (await patient(() => (blob.type === "image/jpeg" ? uploadPicture(blob, () => {}) : uploadDrawing(blob)), waiting)).file_id);
  }
  const body = JSON.parse(JSON.stringify(stored, (key, value) => (key === "file_id" && pictures.has(value) ? sent.get(pictures.get(value)!) : value)));
  const shown = [...q.stem, ...(q.type === "TRUE_FALSE" ? q.statements : q.options).flatMap((o) => o.blocks)];
  const { default_score, tags, ...rest } = about;
  try {
    const created = await patient(() => api<{ id: string }>("questions", {
      method: "POST",
      body: {
        question_type: q.type, visibility: "PRIVATE", ...rest, tags: [...new Set([...tags, ...(q.level ? [q.level] : [])])], difficulty: null, curriculum_tags: [], default_score: q.score && q.score <= 100 ? q.score : default_score,
        ...(shown.some((b) => b.type === "image") ? { has_figure: true } : {}), ...body,
      },
    }), waiting);
    return created.id;
  } catch (error) {
    if (error instanceof ApiError && error.code === "NETWORK") throw new Unsure();
    throw error;
  }
}
