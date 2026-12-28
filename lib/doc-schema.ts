// What a document can hold. Plain .ts without "@/" imports so node:test can load it.
import { Extension, Mark, mergeAttributes, Node, type CommandProps } from "@tiptap/core";
import { ListItem } from "@tiptap/extension-list";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import katex from "katex";
import type { Look } from "./doc-nodes.ts";

/** URLs of the pictures this page has loaded or stored. A pasted picture is taken only if it is one of them. */
export const pictureUrls = new Map<string, string | undefined>();

/** Chain after inserting: one of these at the very end would leave nowhere to tap and type. */
export function endWithParagraph({ tr }: CommandProps) {
  if (["table", "mathBlock", "picture", "pageBreak", "horizontalRule"].includes(tr.doc.lastChild?.type.name ?? "")) tr.insert(tr.doc.content.size, tr.doc.type.schema.nodes.paragraph.create());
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
  // textAlign null: in the middle.
  addAttributes: () =>
    Object.fromEntries(["file_id", "alt", "caption", "width_hint", "drawing", "url", "textAlign"].map((name) => [name, { default: null, rendered: false }])),
  parseHTML: () => [
    {
      tag: "div[data-picture]",
      getAttrs: (element) => {
        const file_id = element.getAttribute("data-file-id") ?? "";
        if (!pictureUrls.has(file_id)) return false;
        const width = Number(element.getAttribute("data-width"));
        return {
          file_id, alt: element.getAttribute("data-alt") ?? "", caption: element.getAttribute("data-caption"),
          width_hint: width || null, url: pictureUrls.get(file_id) ?? null, textAlign: element.getAttribute("data-align"),
          drawing: JSON.parse(element.getAttribute("data-drawing") ?? "null"),
        };
      },
    },
  ],
  renderHTML: ({ node }) => {
    const { file_id, alt, caption, width_hint, drawing, textAlign } = node.attrs;
    return ["div", { "data-picture": "", "data-file-id": file_id, "data-alt": alt, "data-caption": caption, "data-width": width_hint, "data-align": textAlign, "data-drawing": drawing && JSON.stringify(drawing) }];
  },
});

const Title = Node.create({
  name: "title",
  group: "block",
  content: "inline*",
  defining: true,
  parseHTML: () => [{ tag: "p[data-title]", priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ["p", mergeAttributes(HTMLAttributes, { "data-title": "" }), 0],
});

const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  parseHTML: () => [{ tag: "div[data-page-break]" }],
  renderHTML: () => ["div", { "data-page-break": "" }],
});

const NAMED: Record<string, string | null> = {
  black: null, white: "#ffffff", red: "#ff0000", blue: "#0000ff", green: "#008000", yellow: "#ffff00", lime: "#00ff00", aqua: "#00ffff", cyan: "#00ffff",
  fuchsia: "#ff00ff", magenta: "#ff00ff", navy: "#000080", teal: "#008080", purple: "#800080", maroon: "#800000", olive: "#808000", gray: "#808080", silver: "#c0c0c0", orange: "#ffa500",
};
/** A colour of a pasted page as #rrggbb; null for black, for see-through and for what is not known. */
export function toHex(color: string): string | null {
  const text = color.trim().toLowerCase();
  if (text in NAMED) return NAMED[text];
  const parts = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(text);
  const hex = parts ? (parseFloat(parts[4] ?? "1") === 0 ? null : `#${parts.slice(1, 4).map((n) => Math.min(Number(n), 255).toString(16).padStart(2, "0")).join("")}`) : /^#[0-9a-f]{6}$/.test(text) ? text : null;
  return hex === "#000000" ? null : hex;
}
const toPoints = (size: string) => {
  const [, value, unit] = /^([\d.]+)(pt|px)$/.exec(size.trim()) ?? [];
  const points = Number(value) * (unit === "px" ? 0.75 : 1);
  return points >= 1 && points <= 400 ? Math.round(points * 2) / 2 : null;
};
/** A font by its name only: it is written into a style. */
export const fontName = (font: string) => {
  const first = font.split(",")[0].replace(/["']/g, "").trim();
  return /^[\p{L}\d][\p{L}\d .-]{0,60}$/u.test(first) && !/^(VNI|Symbol|Wingdings|Webdings|MT Extra|Cambria Math|KaTeX|inherit|initial|serif|sans-serif|monospace|system-ui)/i.test(first) ? first : null;
};

/** Colour, size and font in one mark, so that a run stays one run. */
const TextStyle = Mark.create({
  name: "textStyle",
  priority: 101,
  addAttributes: () => ({
    color: { default: null, renderHTML: (a) => (a.color ? { style: `color: ${a.color}` } : {}) },
    background: { default: null, renderHTML: (a) => (a.background ? { style: `background-color: ${a.background}` } : {}) },
    size: { default: null, renderHTML: (a) => (a.size ? { style: `font-size: ${a.size}pt` } : {}) },
    font: { default: null, renderHTML: (a) => (a.font ? { style: `font-family: "${a.font}"` } : {}) },
  }),
  parseHTML: () => [
    {
      tag: "span",
      getAttrs: (element) => {
        const look: Look = {};
        // A mark replaces the one around it: what the outer spans say is taken along.
        for (let el: HTMLElement | null = element; el?.tagName === "SPAN"; el = el.parentElement) {
          const { color, backgroundColor, fontSize, fontFamily } = el.style;
          look.color ??= toHex(color);
          look.background ??= toHex(backgroundColor);
          look.size ??= toPoints(fontSize);
          look.font ??= fontName(fontFamily);
        }
        return Object.values(look).some(Boolean) ? look : false;
      },
    },
  ],
  renderHTML: ({ HTMLAttributes }) => ["span", HTMLAttributes, 0],
});

const TEXT_BLOCKS = ["paragraph", "heading", "title"];
/** The same change on every kind of text block in the selection. */
export const blockAttributes = (attrs: Record<string, unknown>) => ({ commands }: CommandProps) => {
  for (const type of TEXT_BLOCKS) commands.updateAttributes(type, attrs);
  return true;
};

/** Word's "single" is the height of the font itself, about 1.2 in CSS. */
const LINE = 1.2;
export const MAX_INDENT = 8;
const BlockStyle = Extension.create({
  name: "blockStyle",
  addGlobalAttributes: () => [
    {
      types: TEXT_BLOCKS,
      attributes: {
        textAlign: {
          default: null,
          parseHTML: (element) => (["center", "right", "justify"].includes(element.style.textAlign) ? element.style.textAlign : null),
          renderHTML: (attributes) => (attributes.textAlign ? { style: `text-align: ${attributes.textAlign}` } : {}),
        },
        lineHeight: {
          default: null,
          parseHTML: (element) => Number(element.getAttribute("data-line")) || null,
          renderHTML: (attributes) => (attributes.lineHeight ? { "data-line": attributes.lineHeight, style: `line-height: ${Math.round(attributes.lineHeight * LINE * 1000) / 1000}` } : {}),
        },
        indent: {
          default: 0,
          parseHTML: (element) => Math.min(Math.max(Math.round(Number(element.getAttribute("data-indent"))) || 0, 0), MAX_INDENT),
          renderHTML: (attributes) => (attributes.indent ? { "data-indent": attributes.indent, style: `margin-left: ${attributes.indent * 1.27}cm` } : {}),
        },
      },
    },
  ],
  addKeyboardShortcuts() {
    const align = (textAlign: string | null) => () => this.editor.commands.command(blockAttributes({ textAlign }));
    return { "Mod-Shift-l": align(null), "Mod-Shift-e": align("center"), "Mod-Shift-r": align("right"), "Mod-Shift-j": align("justify") };
  },
});

/** After lists and tables have had their turn, Tab writes a tab. */
const TabKey = Extension.create({
  name: "tabKey",
  priority: 10,
  addKeyboardShortcuts() {
    return { Tab: () => this.editor.isActive("listItem") || this.editor.commands.insertContent({ type: "text", text: "\t" }) };
  },
});

export const documentExtensions = () => [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    blockquote: false,
    code: false,
    codeBlock: false,
    link: false,
    listItem: false,
    // Would append a paragraph to every document that ends in a table or formula.
    trailingNode: false,
  }),
  ListItem.extend({ content: "paragraph (bulletList | orderedList)*" }),
  Title,
  PageBreak,
  TextStyle,
  Subscript.extend({ excludes: "subscript superscript" }),
  Superscript.extend({ excludes: "subscript superscript" }),
  BlockStyle,
  TabKey,
  Table.configure({ resizable: false, renderWrapper: true, cellMinWidth: 40 }),
  TableRow,
  TableHeader.extend({ content: "paragraph+" }),
  TableCell.extend({ content: "paragraph+" }),
  mathNode("mathInline"),
  mathNode("mathBlock"),
  Picture,
];
