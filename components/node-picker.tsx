"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, query } from "@/lib/api";
import type { CurriculumItem, CurriculumNode, Page } from "@/lib/types";
import { Select } from "./ui";

export type PickedNode = { curriculum_id: string; node_id: string; name: string };

/** Curriculum, then one node of its tree (design 10.12). Hidden when the subject has no curriculum. */
export function NodePicker({ subjectId, gradeId, current, label = "Chủ đề trong chương trình", onPick, onCurriculum }: {
  /** The curriculum the question is already tagged with. */
  subjectId: string; gradeId: string; current?: string; label?: string; onPick: (node: PickedNode) => void;
  /** The curriculum in use, also when no node is picked ("" while there is none). */
  onCurriculum?: (id: string) => void;
}) {
  const [chosen, setChosen] = useState("");
  const curricula = useQuery({
    queryKey: ["curricula", subjectId, gradeId],
    enabled: !!subjectId,
    queryFn: () => api<Page<CurriculumItem>>(`subjects/${subjectId}/curricula${query({ grade_level_id: gradeId, pageSize: 100 })}`),
  });
  const list = curricula.data?.items ?? [];
  // What the teacher chose, else what the question already uses, else the series this organization teaches.
  const curriculum = (list.find((c) => c.id === chosen) ?? list.find((c) => c.id === current)
    ?? list.find((c) => c.code === "KNTT") ?? (list.length === 1 ? list[0] : undefined))?.id ?? "";
  const nodes = useQuery({
    queryKey: ["nodes", curriculum],
    enabled: !!curriculum,
    queryFn: () => api<{ items: CurriculumNode[] }>(`curricula/${curriculum}/nodes`),
  });
  useEffect(() => onCurriculum?.(curriculum), [curriculum, onCurriculum]);
  if (!subjectId || curricula.data?.items.length === 0) return null;
  if (curricula.error) return <p role="alert" className="text-sm text-danger">⚠ Chưa tải được chương trình.</p>;
  // Tree order: the materialised path sorts a child right after its parent.
  // Under a chosen grade only its own nodes; a node without a grade belongs to every grade.
  const items = [...(nodes.data?.items ?? [])].filter((n) => n.is_active && (!gradeId || !n.grade_level_id || n.grade_level_id === gradeId));
  const byParent = new Map<string | null, CurriculumNode[]>();
  // A root has parent_id null or no parent_id at all.
  for (const n of items) byParent.set(n.parent_id ?? null, [...(byParent.get(n.parent_id ?? null) ?? []), n]);
  const ordered: { node: CurriculumNode; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const node of (byParent.get(parent) ?? []).sort((a, b) => a.sort_order - b.sort_order)) {
      ordered.push({ node, depth });
      walk(node.id, depth + 1);
    }
  };
  walk(null, 0);
  return (
    <>
      {list.length > 1 && (
        <Select label="Chương trình" value={curriculum} onChange={(e) => setChosen(e.target.value)}>
          <option value="">Chọn chương trình</option>
          {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      )}
      <Select label={label} value="" disabled={!ordered.length} onChange={(e) => {
        const found = ordered.find((o) => o.node.id === e.target.value);
        if (found) onPick({ curriculum_id: curriculum, node_id: found.node.id, name: found.node.name });
      }}>
        <option value="">{!curriculum && list.length ? "Chọn chương trình trước" : nodes.data && !ordered.length ? "Chương trình chưa có mục nào" : "Chọn mục"}</option>
        {ordered.map(({ node, depth }) => <option key={node.id} value={node.id}>{`${"\u00a0\u00a0\u00a0".repeat(depth)}${node.name}`}</option>)}
      </Select>
    </>
  );
}
