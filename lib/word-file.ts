// The browser's part of opening and saving Word files: pictures are drawn anew and stored, files are handed over as downloads.
import { api } from "./api";
import { nodesOf, PAPER, type DocNode, type Paper } from "./doc-nodes";
import { pictureUrls } from "./doc-schema";
import type { WordPicture } from "./docx-read";
import type { Picture } from "./docx";
import { uploadDrawing, uploadPicture } from "./upload-picture";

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

export type Opened = { title: string; content: DocNode; paper: Paper; notes: string[] };

/** A Word file as a document. Throws UnreadableFile with words for the reader. */
export async function openWord(file: File): Promise<Opened> {
  const { readDocx, toNodes, wordNotes, PENDING } = await import("./docx-read");
  const word = await readDocx(new Uint8Array(await file.arrayBuffer()));
  const { content, pictures } = toNodes(word.lines);
  const notes = wordNotes(word.report);
  // The same picture may stand in two places: it is stored once.
  const stored = new Map<string, Promise<{ file_id: string; url: string } | null>>();
  const store = async ({ part, crop }: WordPicture) => {
    const blob = await draw(word.media.get(part)!, crop);
    return blob && (blob.type === "image/jpeg" ? uploadPicture(blob, () => {}) : uploadDrawing(blob));
  };
  const lost = new Set<string>();
  for (const [i, node] of content.entries()) {
    if (node.type !== "picture") continue;
    const wanted = pictures[Number(String(node.attrs!.file_id).slice(PENDING.length))];
    const key = JSON.stringify([wanted.part, wanted.crop]);
    if (!stored.has(key)) stored.set(key, store(wanted));
    const kept = await stored.get(key)!;
    if (kept) {
      pictureUrls.set(kept.file_id, kept.url);
      node.attrs = { ...node.attrs, ...kept };
    } else {
      lost.add(key);
      content[i] = { type: "paragraph", content: [{ type: "text", text: NO_PICTURE }] };
    }
  }
  if (lost.size) notes.push(`${lost.size} hình có định dạng trình duyệt không đọc được (WMF, EMF). Chỗ đó đang ghi "${NO_PICTURE}". Hãy chụp hình đó rồi chèn lại.`);
  // Somewhere to go on typing.
  if (content.at(-1)?.type !== "paragraph") content.push({ type: "paragraph" });
  return { title: file.name.replace(/\.docx$/i, ""), content: { type: "doc", content }, paper: word.paper ?? PAPER, notes };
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

/** A file name Windows accepts, made from a title. */
export const fileName = (title: string) => title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100).replace(/[. ]+$/, "") || "Tai lieu";

/** The document as a Word file, handed to the browser as a download. `notes` say what Word cannot show. */
export async function saveWord(title: string, content: DocNode, paper: Paper): Promise<{ name: string; notes: string[] }> {
  const pictures = new Map<string, Picture>();
  await Promise.all([...new Set(nodesOf(content, "picture").map((n) => String(n.attrs!.file_id)))].map(async (id) => {
    try {
      pictures.set(id, await toPicture(await (await fetch((await api<{ url: string }>(`files/${id}/download-url`)).url)).blob()));
    } catch {
      // Named by toDocx.
    }
  }));
  const { toDocx } = await import("./docx");
  const { bytes, notes } = await toDocx(content, pictures, paper);
  const name = `${fileName(title)}.docx`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
  link.download = name;
  link.click();
  // Some browsers read the address only after the click has returned.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return { name, notes };
}
