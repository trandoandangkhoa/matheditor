"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonClass, Empty } from "@/components/ui";

/** Plain files have no page for each question: links to one, as the tools write them, are led to the editing page. */
export default function NotFound() {
  const router = useRouter();
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const id = /\/teacher\/questions\/([0-9a-f-]{36})\/?$/.exec(location.pathname)?.[1];
    if (id) router.replace(`/teacher/questions/edit?id=${id}`);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- known only in the browser
    else setLost(true);
  }, [router]);
  return lost ? <Empty action={<Link className={buttonClass()} href="/">Về trang đầu</Link>}>Không có trang này.</Empty> : null;
}
