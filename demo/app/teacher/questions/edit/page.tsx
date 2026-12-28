"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { History } from "@/app/teacher/questions/[id]/history";
import { Editor } from "@/app/teacher/questions/editor";
import { Button, Load, PageHeader, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { QUESTION_TYPE } from "@/lib/labels";
import type { AnswerKey, Question } from "@/lib/types";

function Edit() {
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const cache = useQueryClient();
  const [toast, notify] = useToast();
  const [dirty, setDirty] = useState(false);
  const [history, setHistory] = useState(false);
  const found = useQuery({
    queryKey: ["question", id], staleTime: 0, refetchOnReconnect: false,
    queryFn: async () => {
      const question = await api<Question>(`questions/${id}`);
      return { question, key: (await api<{ answer_key: AnswerKey }>(`questions/${id}/versions/${question.version.version_no}/answer-key`)).answer_key };
    },
  });
  const reload = (message: string) => {
    notify(message);
    return Promise.all([cache.invalidateQueries({ queryKey: ["question", id] }), cache.invalidateQueries({ queryKey: ["questions"] })]);
  };
  return (
    <>
      <Load query={found}>
        {({ question, key }) => (
          <>
            <PageHeader title={QUESTION_TYPE[question.question_type] ?? "Câu hỏi"} actions={<Button variant="secondary" disabled={dirty} onClick={() => setHistory(true)}>Lịch sử ({question.version.version_no} bản)</Button>} />
            <Editor key={`${id}-${question.row_version}`} question={question} answerKey={key} onDirty={setDirty}
              saved={(savedId, message) => (savedId === id ? reload(message) : router.push(`/teacher/questions/edit?id=${savedId}`))} />
            {history && <History question={question} close={() => setHistory(false)} restored={(message) => { setHistory(false); reload(message); }} />}
          </>
        )}
      </Load>
      {toast}
    </>
  );
}

export default function Page() {
  return <Suspense><Edit /></Suspense>;
}
