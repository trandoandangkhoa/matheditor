// A question picture, uploaded and finalized. A photo is redrawn as JPEG first, which drops EXIF data such as the
// place it was taken.
import { api } from "./api";
import { toJpeg } from "./image";
import { putFile } from "./put-file";

export class UnreadablePicture extends Error {}

export async function uploadPicture(file: Blob, progress: (percent: number) => void) {
  const blob = await toJpeg(file).catch(() => {
    throw new UnreadablePicture();
  });
  return send(blob, "anh-cau-hoi.jpg", "image/jpeg", progress);
}

/** A drawn figure as it is: lines and text would blur as JPEG, and our own PNG carries nothing private. */
export const uploadDrawing = (png: Blob) => send(png, "hinh-ve.png", "image/png", () => {});

async function send(blob: Blob, file_name: string, content_type: string, progress: (percent: number) => void) {
  const created = await api<{ id: string; upload: { url: string; headers: Record<string, string> } }>("files", {
    method: "POST",
    // A fixed name: the name on the teacher's device could give the answer away.
    body: { purpose: "QUESTION_MEDIA", file_name, content_type, size_bytes: blob.size },
  });
  await putFile(created.upload.url, created.upload.headers, blob, progress);
  await api(`files/${created.id}/finalize`, { method: "POST", idempotencyKey: crypto.randomUUID() });
  const { url } = await api<{ url: string }>(`files/${created.id}/download-url`);
  return { file_id: created.id, url };
}
