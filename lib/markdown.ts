import { getSchema, type JSONContent } from "@tiptap/core";
import { Image } from "@tiptap/extension-image";
import { MarkdownManager } from "@tiptap/markdown";
import { StarterKit } from "@tiptap/starter-kit";

// The same blocks as the note editor. AI assistants read and write Markdown.
const extensions = [StarterKit, Image];
const manager = new MarkdownManager({ extensions });
const schema = getSchema(extensions);

const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]\s+/gm;

/** Rewrites Markdown the editor has no block for, so that no text is lost. */
function supported(markdown: string) {
  return manager.instance
    .lexer(markdown)
    .map((token) => {
      // Kept as aligned text.
      if (token.type === "table") return `\`\`\`plaintext\n${token.raw.trim()}\n\`\`\`\n\n`;
      if (/^\s*\|?[\s:|-]*-{3}[\s:|-]*\|/m.test(token.raw) && token.type !== "code") {
        throw new Error("Put tables on their own, not inside a list or quote");
      }
      if (token.type === "list") {
        return token.raw.replace(TASK, (_, bullet, mark) => `${bullet}${mark === " " ? "☐" : "☑"} `);
      }
      return token.raw;
    })
    .join("");
}

function tidy(node: JSONContent): JSONContent {
  const content = node.content?.map(tidy);
  // The editor has three heading levels.
  const attrs =
    node.type === "heading" ? { ...node.attrs, level: Math.min(3, node.attrs?.level ?? 1) } : node.attrs;
  return { ...node, ...(attrs && { attrs }), ...(content && { content }) };
}

/** Throws when the result would not open in the editor. */
export function markdownToDoc(markdown: string): JSONContent {
  const doc = tidy(manager.parse(supported(markdown)));
  if (!doc.content?.length) doc.content = [{ type: "paragraph" }];
  const node = schema.nodeFromJSON(doc);
  node.check();
  return node.toJSON();
}

export const docToMarkdown = (doc: JSONContent) => manager.serialize(doc).trim();

/** The two documents one after the other. */
export function joinDocs(first: JSONContent, second: JSONContent): JSONContent {
  const start = [...(first.content ?? [])];
  while (start.length && start.at(-1)?.type === "paragraph" && !start.at(-1)?.content?.length) start.pop();
  return { type: "doc", content: [...start, ...(second.content ?? [])] };
}
