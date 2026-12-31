import { strFromU8, unzipSync } from "fflate";
import type { JSONContent } from "@tiptap/core";
import { docToMarkdown } from "../markdown";

/** A piece of a note or file, with where it is: "Page 3", "Slide 2" or a heading. */
export type Part = { place: string; content: string };

/** About 250 tokens: small enough to send a few to the model. */
const PART_LENGTH = 1000;
const OVERLAP = 120;
/** More than this is not read. About 500 dense pages. */
const MAX_PARTS = 1500;
const MAX_XML = 200 * 1024 * 1024;

/** Cuts at the end of a paragraph, sentence or word, whichever comes near the limit. */
function cut(place: string, text: string): Part[] {
  const parts: Part[] = [];
  let rest = text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  while (rest) {
    if (rest.length <= PART_LENGTH) {
      parts.push({ place, content: rest });
      break;
    }
    const head = rest.slice(0, PART_LENGTH);
    const end =
      [head.lastIndexOf("\n\n"), Math.max(head.lastIndexOf(". "), head.lastIndexOf("। ")) + 1, head.lastIndexOf(" ")]
        .find((at) => at > PART_LENGTH * 0.5) ?? PART_LENGTH;
    parts.push({ place, content: rest.slice(0, end).trim() });
    // A little of the end is repeated, so that a thought cut in two is still found.
    const back = rest.indexOf(" ", Math.max(0, end - OVERLAP));
    rest = rest.slice(back > 0 && back < end ? back : end).trim();
  }
  return parts;
}

export function readNote(content: JSONContent): Part[] {
  const markdown = docToMarkdown(content).replace(/!\[[^\]]*\]\([^)]*\)/g, "");
  // Each heading starts a section. A "#" inside a code block is not a heading.
  const sections: { place: string; lines: string[] }[] = [{ place: "", lines: [] }];
  let inCode = false;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) inCode = !inCode;
    const heading = inCode ? null : /^#{1,6}\s+(.*)/.exec(line);
    if (heading) sections.push({ place: heading[1].slice(0, 200), lines: [] });
    else sections.at(-1)!.lines.push(line);
  }
  return sections
    .flatMap(({ place, lines }) => {
      const text = lines.join("\n").trim();
      return text ? cut(place, text) : place ? [{ place, content: place }] : [];
    })
    .slice(0, MAX_PARTS);
}

export async function readPdf(data: Uint8Array): Promise<Part[]> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data, useSystemFonts: true, verbosity: 0 });
  const parts: Part[] = [];
  try {
    const pdf = await task.promise;
    for (let number = 1; number <= pdf.numPages && parts.length < MAX_PARTS; number++) {
      const page = await pdf.getPage(number);
      const { items } = await page.getTextContent();
      const text = items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : "")).join("");
      parts.push(...cut(`Page ${number}`, text));
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  return parts.slice(0, MAX_PARTS);
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeXml = (text: string) =>
  text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, name: string) => {
    if (name[0] !== "#") return NAMED[name] ?? all;
    return String.fromCodePoint(name[1] === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
  });

/** The text of every paragraph in a slide. */
const slideText = (xml: string) =>
  [...xml.matchAll(/<a:p[ >][\s\S]*?<\/a:p>/g)]
    .map(([paragraph]) => [...paragraph.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)].map((t) => unescapeXml(t[1])).join(""))
    .filter((line) => line.trim())
    .join("\n");

/** Id to path, from the .rels file next to a part of the presentation. */
function links(files: Record<string, Uint8Array>, path: string) {
  const [, folder, name] = /^(.*\/)([^/]+)$/.exec(path)!;
  const xml = files[`${folder}_rels/${name}.rels`];
  const found = new Map<string, string>();
  for (const [tag] of (xml ? strFromU8(xml) : "").matchAll(/<Relationship [^>]*>/g)) {
    const id = / Id="([^"]+)"/.exec(tag)?.[1];
    const target = / Target="([^"]+)"/.exec(tag)?.[1];
    if (id && target) found.set(id, new URL(target, `file:///${folder}`).pathname.slice(1));
  }
  return found;
}

export function readPptx(data: Uint8Array): Part[] {
  let size = 0;
  const files = unzipSync(data, {
    filter: ({ name, originalSize }) => {
      if (!/^ppt\/.*\.(xml|rels)$/.test(name)) return false;
      size += originalSize;
      if (size > MAX_XML) throw new Error("The presentation is too large to read");
      return true;
    },
  });
  const main = "ppt/presentation.xml";
  if (!files[main]) throw new Error("This is not a presentation");
  const slides = links(files, main);
  // The order here is the order you see. File names can be in another order.
  const order = [...strFromU8(files[main]).matchAll(/<p:sldId [^>]*r:id="([^"]+)"/g)].map(([, id]) => slides.get(id));
  return order
    .flatMap((path, index) => {
      if (!path || !files[path]) return [];
      const notes = [...links(files, path).values()].find((target) => target.includes("/notesSlides/"));
      const spoken = notes && files[notes] ? slideText(strFromU8(files[notes])) : "";
      return cut(`Slide ${index + 1}`, [slideText(strFromU8(files[path])), spoken].filter(Boolean).join("\n\n"));
    })
    .slice(0, MAX_PARTS);
}
