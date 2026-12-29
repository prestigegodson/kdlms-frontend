import { generateHTML, generateJSON } from "@tiptap/core";
import { richTextExtensions } from "@/components/richText/richTextExtensions";

/** Pasted HTML reduced to what the newsletter's rich-text editor can hold, so the preview shows what is kept. */
export function toRichText(html: string): string {
  const extensions = richTextExtensions({
    allowLists: true,
    allowImages: false,
    allowHeadings: true,
    allowBlockquote: true,
    allowLinks: true,
    allowMath: false,
  });
  return generateHTML(generateJSON(html, extensions), extensions);
}
