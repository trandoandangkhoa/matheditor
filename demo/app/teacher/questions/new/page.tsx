"use client";

import { useRouter } from "next/navigation";
import { Editor } from "@/app/teacher/questions/editor";
import { PageHeader } from "@/components/ui";

export default function NewQuestion() {
  const router = useRouter();
  return (
    <>
      <PageHeader title="Soạn câu hỏi" />
      <Editor question={null} answerKey={null} saved={(id) => router.replace(`/teacher/questions/edit?id=${id}`)} />
    </>
  );
}
