import katex from "katex";
import { memo } from "react";
import { splitMath } from "@/lib/math";

/**
 * One formula. Memoised: a page with many is drawn again on every timer tick and keystroke, and KaTeX should not be.
 * trust: false refuses \href, \includegraphics and raw HTML; bad input renders as red source.
 */
export const Formula = memo(function Formula({ latex, display }: { latex: string; display?: boolean }) {
  return (
    <span className={display ? "formula-block" : undefined}
      dangerouslySetInnerHTML={{ __html: katex.renderToString(latex, { displayMode: display, throwOnError: false, trust: false, maxExpand: 500 }) }} />
  );
});

/** Text with inline and block math. Text stays React text; only KaTeX's own output is inserted as HTML. */
export function MathText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={`formula-line min-w-0 whitespace-pre-wrap break-words ${className ?? ""}`}>
      {splitMath(text).map((segment, i) =>
        segment.math ? (
          <Formula key={i} latex={segment.value} display={segment.block} />
        ) : (
          segment.value
        ),
      )}
    </div>
  );
}
