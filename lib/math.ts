export type Segment = { math: boolean; block: boolean; value: string };

// $$…$$ and \[…\] are block math; $…$ and \(…\) are inline. "\$" is a literal dollar sign.
const PATTERN = /\\\$|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$((?:\\.|[^$\\\n])+?)\$|\\\(([\s\S]+?)\\\)/g;

export function splitMath(text: string): Segment[] {
  const out: Segment[] = [];
  let plain = "";
  let last = 0;
  const flush = () => {
    if (plain) out.push({ math: false, block: false, value: plain });
    plain = "";
  };
  for (const match of text.matchAll(PATTERN)) {
    plain += text.slice(last, match.index);
    last = match.index + match[0].length;
    if (match[0] === "\\$") {
      plain += "$";
      continue;
    }
    flush();
    const block = match[1] ?? match[2];
    out.push({ math: true, block: block !== undefined, value: block ?? match[3] ?? match[4] });
  }
  plain += text.slice(last);
  flush();
  return out;
}

/** MathLive writes the plain text of a numeric fraction as "(2)/(3)"; answer keys are written "2/3". */
export const plainAnswer = (text: string) => text.replace(/^(-?)\((-?\d+(?:[.,]\d+)?)\)\/\((-?\d+(?:[.,]\d+)?)\)$/, "$1$2/$3");
