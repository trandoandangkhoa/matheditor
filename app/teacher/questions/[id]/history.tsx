"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Blocks } from "@/components/blocks";
import { Alert, Button, ErrorPanel, Modal, Skeleton } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { withoutUrls } from "@/lib/blocks";
import { errorMessage } from "@/lib/messages";
import type { AnswerKey, Question, QuestionContent } from "@/lib/types";
import { Preview } from "../editor";

type Version = { version_no: number; created_at: string; change_note: string | null; published_at: string | null; used_in_assessments: number };

/** The versions of a question; an old one comes back as a new version, so nothing is ever overwritten. */
export function History({ question, close, restored }: { question: Question; close: () => void; restored: (message: string) => void }) {
  const [shown, setShown] = useState<number | null>(null);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const versions = useQuery({ queryKey: ["question", question.id, "versions", question.row_version], queryFn: () => api<Version[]>(`questions/${question.id}/versions`) });
  const path = `questions/${question.id}/versions/${shown}`;
  const old = useQuery({ queryKey: ["question", question.id, "version", shown], enabled: shown !== null, queryFn: () => api<{ content: QuestionContent }>(path) });
  // Needed to bring a version back; someone who may only read the question does not get it.
  const key = useQuery({ queryKey: ["question", question.id, "version", shown, "key"], enabled: shown !== null && question.can_edit, queryFn: () => api<{ answer_key: AnswerKey }>(`${path}/answer-key`) });
  const editable = question.can_edit && (question.status === "DRAFT" || question.status === "PUBLISHED");

  const restore = async () => {
    setBusy(true);
    setFailure("");
    try {
      await api(`questions/${question.id}/versions`, {
        method: "POST", version: question.row_version,
        body: withoutUrls({ content: old.data!.content, answer_key: key.data!.answer_key, change_note: `Khôi phục từ phiên bản ${shown}` }),
      });
      restored(`Đã khôi phục phiên bản ${shown} thành phiên bản mới`);
    } catch (error) {
      setFailure(error instanceof ApiError && error.code === "CONCURRENCY_CONFLICT" ? "Câu hỏi vừa được sửa ở nơi khác. Hãy tải lại trang rồi thử lại." : errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open wide title="Lịch sử phiên bản" onClose={close}>
      {versions.error ? <ErrorPanel error={versions.error} retry={() => versions.refetch()} /> : !versions.data ? <Skeleton /> : (
        <ul aria-label="Các phiên bản" className="flex max-h-60 flex-col overflow-y-auto rounded-lg border border-border">
          {versions.data.map((v) => (
            <li key={v.version_no} className="flex flex-wrap items-center gap-x-3 border-b border-border px-3 last:border-0">
              <button type="button" aria-pressed={shown === v.version_no} className="min-h-11 flex-1 cursor-pointer text-left text-sm aria-pressed:font-semibold aria-pressed:text-portal"
                onClick={() => { setShown(v.version_no); setFailure(""); }}>
                Phiên bản {v.version_no} · {new Date(v.created_at).toLocaleString("vi-VN")}
                {v.version_no === question.latest_version_no && " · mới nhất"}
                {v.published_at && " · đã xuất bản"}
                {v.used_in_assessments > 0 && ` · dùng trong ${v.used_in_assessments} đề`}
                {v.change_note && <span className="block text-muted">{v.change_note}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {shown !== null && (
        <section aria-label={`Phiên bản ${shown}`} className="mt-4 flex flex-col gap-3">
          {old.error ? <ErrorPanel error={old.error} retry={() => old.refetch()} /> : !old.data ? <Skeleton /> : (
            <div className="max-h-[40dvh] overflow-y-auto rounded-lg border border-border p-3">
              <Preview content={old.data.content} />
              {!!key.data?.answer_key.solution_blocks?.length && (
                <div className="mt-3 border-t border-border pt-3"><h3 className="mb-1 font-semibold">Lời giải</h3><Blocks blocks={key.data.answer_key.solution_blocks} /></div>
              )}
            </div>
          )}
          {!!key.error && <Alert>Chưa tải được đáp án của phiên bản này nên chưa khôi phục được. <button type="button" className="cursor-pointer underline" onClick={() => key.refetch()}>Thử lại</button></Alert>}
          {failure && <Alert>{failure}</Alert>}
          {editable && shown !== question.latest_version_no && (
            <div className="flex flex-col items-start gap-1">
              <Button busy={busy} disabled={!old.data || !key.data} onClick={restore}>Khôi phục phiên bản {shown}</Button>
              <p className="text-sm text-muted">Tạo một phiên bản mới có nội dung và đáp án này. Các phiên bản khác vẫn còn.{question.status === "PUBLISHED" && " Câu hỏi trở lại bản nháp, cần xuất bản lại."}</p>
            </div>
          )}
        </section>
      )}
    </Modal>
  );
}
