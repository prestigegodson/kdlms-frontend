import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { richTextExtensions } from "@/components/richText/richTextExtensions";

describe("richTextExtensions", () => {
  it("has no links unless asked for", () => {
    expect(
      getSchema(richTextExtensions({ allowLists: true, allowImages: false })).marks.link,
    ).toBeUndefined();
  });

  it("doesn't extend a link into the text typed after it", () => {
    const schema = getSchema(
      richTextExtensions({ allowLists: true, allowImages: false, allowLinks: true }),
    );

    expect(schema.marks.link.spec.inclusive).toBe(false);
  });
});
