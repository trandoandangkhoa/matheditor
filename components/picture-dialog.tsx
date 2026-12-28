"use client";

import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/messages";
import { pictureUrls } from "@/lib/question-schema";
import { uploadPicture, UnreadablePicture } from "@/lib/upload-picture";
import { BlockImage } from "./blocks";
import { Alert, Button, Input, Modal } from "./ui";

export type PictureAttrs = { file_id: string; url: string | null; alt: string; caption: string | null; width_hint: number | null };

const WIDTHS: [string, number | null][] = [["Nhỏ", 240], ["Vừa", 420], ["Rộng hết trang", null]];

/** Choose, describe and size a picture (design ChenAnh). The upload starts as soon as a file is chosen. */
export function PictureDialog({ initial, file, done, remove, close }: {
  initial?: Partial<PictureAttrs>; file?: File; done: (attrs: PictureAttrs) => void; remove: () => void; close: () => void;
}) {
  const [picture, setPicture] = useState(initial?.file_id ? { file_id: initial.file_id, url: initial.url ?? null } : null);
  const [alt, setAlt] = useState(initial?.alt ?? "");
  const [caption, setCaption] = useState(initial?.caption ?? "");
  const [width, setWidth] = useState(initial ? (initial.width_hint ?? null) : 420);
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState<{ text: string; file?: Blob } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  const send = async (chosen: Blob) => {
    setFailure(null);
    setProgress(0);
    try {
      const uploaded = await uploadPicture(chosen, setProgress);
      pictureUrls.set(uploaded.file_id, uploaded.url);
      setPicture(uploaded);
    } catch (error) {
      setFailure(error instanceof UnreadablePicture
        ? { text: "Không đọc được tệp này. Hãy chọn ảnh JPG, PNG hoặc WebP." }
        : { text: errorMessage(error), file: chosen });
    } finally {
      setProgress(null);
    }
  };

  useEffect(() => {
    if (file && !started.current) {
      started.current = true;
      void send(file);
    }
  });

  const take = (files?: FileList | null) => {
    const chosen = files?.[0];
    if (chosen && progress === null) void send(chosen);
  };

  return (
    <Modal open title={initial?.file_id ? "Sửa ảnh" : "Chèn ảnh"} onClose={close}>
      <div className="flex flex-col gap-3" onPaste={(e) => e.clipboardData.files.length && take(e.clipboardData.files)}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); take(e.dataTransfer.files); }}>
        <div className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border p-3 text-center">
          {progress !== null ? (
            <p role="status" className="text-sm">Đang tải hình lên… {progress}% <progress max={100} value={progress} aria-label="Tiến độ tải hình" /></p>
          ) : picture ? (
            <BlockImage id={picture.file_id} url={picture.url ?? undefined} alt={alt || "Ảnh đã chọn"} width={240} />
          ) : (
            <p className="text-sm text-muted">Ảnh bạn chọn hiện ở đây</p>
          )}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Tệp ảnh"
            onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
          <Button variant="secondary" disabled={progress !== null} onClick={() => input.current?.click()}>Chọn từ máy hoặc chụp ảnh</Button>
          <p className="text-xs text-muted">Hoặc kéo ảnh vào đây, hoặc dán bằng Ctrl+V. Nhận JPG, PNG, WebP.</p>
        </div>
        {failure && (
          <Alert>
            {failure.text}{" "}
            {failure.file && <Button variant="secondary" onClick={() => send(failure.file!)}>Thử lại</Button>}
          </Alert>
        )}
        <Input label="Mô tả ảnh (bắt buộc)" maxLength={500} required value={alt} onChange={(e) => setAlt(e.target.value)}
          hint="Học sinh khiếm thị nghe được mô tả này. Đừng ghi đáp án vào đây." />
        <Input label="Chú thích dưới ảnh" maxLength={500} value={caption} onChange={(e) => setCaption(e.target.value)} />
        <fieldset className="flex flex-wrap gap-4">
          <legend className="text-sm font-medium">Cỡ ảnh trong đề</legend>
          {WIDTHS.map(([name, value]) => (
            <label key={name} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="radio" name="width" className="size-5" checked={width === value} onChange={() => setWidth(value)} />{name}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          {initial?.file_id && <Button variant="danger" className="mr-auto" onClick={remove}>Xóa ảnh</Button>}
          <Button variant="secondary" onClick={close}>Hủy</Button>
          <Button disabled={!picture || !alt.trim() || progress !== null}
            onClick={() => done({ ...picture!, alt: alt.trim(), caption: caption.trim() || null, width_hint: width })}>
            {initial?.file_id ? "Cập nhật" : "Chèn vào đề"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
