"use client";

import { useState } from "react";
import { api } from "@/lib/api";

/**
 * A picture behind a short-lived signed URL. When it no longer loads (the page stayed open), one new URL is asked
 * for; the API gives it only to those who may see the picture.
 */
export function BlockImage({ id, url, alt, width }: { id: string; url?: string; alt: string; width?: number }) {
  const [renewed, setRenewed] = useState<{ from?: string; url: string } | null>(null);
  const source = renewed && renewed.from === url ? renewed.url : url;
  if (!source)
    return <p role="img" aria-label={alt} className="rounded-lg border border-dashed border-border p-3 text-sm text-muted">Hình chưa hiển thị được: {alt}</p>;
  const renew = () => {
    if (renewed?.from === url) return;
    api<{ url: string }>(`files/${id}/download-url`).then((r) => setRenewed({ from: url, url: r.url }), () => {});
  };
  return (
    // next/image would cache the signed URL past its expiry. No link around it: a tap on a picture inside an
    // answer option has to choose the option.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={source} alt={alt} decoding="async" onError={renew} style={{ maxWidth: width && `min(${width}px, 100%)` }} className="h-auto max-w-full" />
  );
}

