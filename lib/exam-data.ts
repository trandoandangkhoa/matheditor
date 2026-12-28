// What an exported test needs beyond the assessment itself: the answer keys and the bytes of its pictures.
import { api } from "./api";
import type { Block, ImageBlock } from "./blocks";
import type { Picture } from "./docx";
import { fileName, toExam, type Exam } from "./exam";
import type { AnswerKey, Assessment } from "./types";

/** Runs `work` over `items`, a few at a time. */
async function each<T>(items: T[], work: (item: T) => Promise<void>, atOnce = 6) {
  const rest = [...items];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    for (let item = rest.shift(); item !== undefined; item = rest.shift()) await work(item);
  }));
}

/** By item id. Null where the teacher may not see the key (403, 404); any other failure stops the export. */
export async function loadKeys(value: Assessment) {
  const keys = new Map<string, AnswerKey | null>();
  await each(value.sections.flatMap((s) => s.items), async (item) => {
    try {
      keys.set(item.id, (await api<{ answer_key: AnswerKey }>(`questions/${item.question_id}/versions/${item.question_version_no}/answer-key`)).answer_key);
    } catch (error) {
      if (![403, 404].includes((error as { status?: number }).status ?? 0)) throw error;
      keys.set(item.id, null);
    }
  });
  return keys;
}

function imagesOf(exam: Exam) {
  const found = new Map<string, ImageBlock>();
  const read = (blocks?: Block[]) => blocks?.forEach((b) => b.type === "image" && found.set(b.file_id, b));
  for (const { content, key } of exam.sections.flatMap((s) => s.items)) {
    read(content.blocks);
    [...(content.options ?? []), ...(content.statements ?? [])].forEach((o) => read(o.blocks));
    [key?.solution_blocks, key?.grading_guide_blocks, key?.reference_solution_blocks].forEach(read);
  }
  return [...found.values()];
}

async function toPicture(blob: Blob): Promise<Picture> {
  const image = await createImageBitmap(blob);
  const { width, height } = image;
  const kept = /^image\/(png|jpeg)$/.exec(blob.type)?.[1] as Picture["type"] | undefined;
  if (kept) return { bytes: new Uint8Array(await blob.arrayBuffer()), type: kept, width, height };
  // Older Word versions do not read WebP and the like.
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")!.drawImage(image, 0, 0);
  return { bytes: new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer()), type: "png", width, height };
}

/** Pictures by file id. One that cannot be had is left out: the export then names it in its notes. */
export async function loadPictures(exam: Exam) {
  const pictures = new Map<string, Picture>();
  const get = async (url: string) => {
    const reply = await fetch(url);
    if (!reply.ok) throw new Error(String(reply.status));
    return toPicture(await reply.blob());
  };
  await each(imagesOf(exam), async ({ file_id: id, url }) => {
    try {
      // The signed URL may have run out while the page stayed open.
      const picture = await (url ? get(url) : Promise.reject(new Error("no url"))).catch(async () => get((await api<{ url: string }>(`files/${id}/download-url`)).url));
      pictures.set(id, picture);
    } catch {
      // Named by toDocx.
    }
  });
  return pictures;
}

/** The test as a Word file, handed to the browser as a download. `notes` say what Word cannot show. */
export async function downloadWord(value: Assessment, answers: boolean): Promise<{ name: string; notes: string[] }> {
  const exam = toExam(value, answers ? await loadKeys(value) : undefined);
  // Loaded on demand: most visits to this page export nothing.
  const [{ toDocx }, pictures] = await Promise.all([import("./docx"), loadPictures(exam)]);
  const { bytes, notes } = await toDocx(exam, answers, pictures);
  const name = `${fileName(value.title)}${answers ? " - dap an" : ""}.docx`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
  link.download = name;
  link.click();
  // Some browsers read the address only after the click has returned.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return { name, notes };
}
