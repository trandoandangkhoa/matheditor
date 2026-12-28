// The editor's schema: only what the stored format can hold. Plain .ts without "@/" imports so node:test can load it.
import { Extension, mergeAttributes, Node, type CommandProps } from "@tiptap/core";
import { ListItem } from "@tiptap/extension-list";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import katex from "katex";

/** Signed URLs of the pictures this page has loaded or uploaded. A pasted picture is taken only if it is one of them. */
export const pictureUrls = new Map<string, string | undefined>();

/** Chain after inserting: a table, picture or block formula at the very end would leave nowhere to tap and type. */
export function endWithParagraph({ tr }: CommandProps) {
  if (["table", "mathBlock", "picture"].includes(tr.doc.lastChild?.type.name ?? "")) tr.insert(tr.doc.content.size, tr.doc.type.schema.nodes.paragraph.create());
  return true;
}

function mathNode(name: "mathInline" | "mathBlock") {
  const block = name === "mathBlock";
  const tag = block ? "div" : "span";
  const marker = block ? "data-math-block" : "data-math-inline";
  return Node.create({
    name,
    group: block ? "block" : "inline",
    inline: !block,
    atom: true,
    selectable: true,
    marks: "",
    addAttributes: () => ({
      latex: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-latex"),
        renderHTML: (attributes) => ({ "data-latex": attributes.latex }),
      },
    }),
    parseHTML: () => [{ tag: `${tag}[${marker}]` }],
    renderHTML: ({ HTMLAttributes }) => [tag, mergeAttributes(HTMLAttributes, { [marker]: "" })],
    renderText: ({ node }) => (block ? `$$${node.attrs.latex}$$` : `$${node.attrs.latex}$`),
    addNodeView: () => ({ node }) => {
      const dom = document.createElement(tag);
      dom.className = block ? "math-block" : "math-inline";
      let latex: string | null = null;
      const render = (next: string) => {
        if (next === latex) return;
        latex = next;
        // Same safety options as math.tsx.
        katex.render(next, dom, { displayMode: block, throwOnError: false, trust: false, maxExpand: 500 });
      };
      render(node.attrs.latex);
      return {
        dom,
        update: (next) => {
          if (next.type !== node.type) return false;
          render(next.attrs.latex);
          return true;
        },
      };
    },
  });
}

/** The component adds the node view. Its HTML carries no URL, so a pasted page cannot bring in a picture of its own. */
export const Picture = Node.create({
  name: "picture",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes: () =>
    Object.fromEntries(["file_id", "alt", "caption", "width_hint", "drawing", "url", "url_expires_at"].map((name) => [name, { default: null, rendered: false }])),
  parseHTML: () => [
    {
      tag: "div[data-picture]",
      getAttrs: (element) => {
        const file_id = element.getAttribute("data-file-id") ?? "";
        if (!pictureUrls.has(file_id)) return false;
        const width = Number(element.getAttribute("data-width"));
        return {
          file_id, alt: element.getAttribute("data-alt") ?? "", caption: element.getAttribute("data-caption"),
          width_hint: width || null, url: pictureUrls.get(file_id) ?? null,
          drawing: JSON.parse(element.getAttribute("data-drawing") ?? "null"),
        };
      },
    },
  ],
  renderHTML: ({ node }) => {
    const { file_id, alt, caption, width_hint, drawing } = node.attrs;
    return ["div", { "data-picture": "", "data-file-id": file_id, "data-alt": alt, "data-caption": caption, "data-width": width_hint, "data-drawing": drawing && JSON.stringify(drawing) }];
  },
});

const Align = Extension.create({
  name: "align",
  addGlobalAttributes: () => [
    {
      types: ["paragraph"],
      attributes: {
        textAlign: {
          default: null,
          parseHTML: (element) => (["center", "right"].includes(element.style.textAlign) ? element.style.textAlign : null),
          renderHTML: (attributes) => (attributes.textAlign ? { style: `text-align: ${attributes.textAlign}` } : {}),
        },
      },
    },
  ],
});

const CenteredTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: null,
        parseHTML: (element) => (element.getAttribute("data-align") === "center" ? "center" : null),
        renderHTML: (attributes) => (attributes.align ? { "data-align": attributes.align } : {}),
      },
    };
  },
});

export const questionExtensions = () => [
  StarterKit.configure({
    heading: false,
    blockquote: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    link: false,
    strike: false,
    listItem: false,
    // Would append a paragraph to content that ends in a table or formula.
    trailingNode: false,
  }),
  ListItem.extend({ content: "paragraph" }),
  Subscript.extend({ excludes: "subscript superscript" }),
  Superscript.extend({ excludes: "subscript superscript" }),
  Align,
  CenteredTable.configure({ resizable: false, renderWrapper: true, cellMinWidth: 80 }),
  TableRow,
  // Several paragraphs only until a paste is tidied: with exactly one, the parser would push the second into a new cell.
  TableHeader.extend({ content: "paragraph+" }),
  TableCell.extend({ content: "paragraph+" }),
  mathNode("mathInline"),
  mathNode("mathBlock"),
  Picture,
];
