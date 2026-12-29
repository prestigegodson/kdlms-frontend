import { Editor, getSchema } from "@tiptap/core";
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

  describe("merging table cells", () => {
    function cellPositions(editor: Editor): number[] {
      const positions: number[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === "tableCell") positions.push(pos);
      });
      return positions;
    }

    function tableEditor(): Editor {
      const editor = new Editor({
        extensions: richTextExtensions({ allowLists: true, allowImages: false, allowTables: true }),
      });
      editor.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: false });
      return editor;
    }

    it.each([
      { direction: "side by side", other: 1, attribute: "colspan" },
      { direction: "stacked", other: 2, attribute: "rowspan" },
    ])("merges cells $direction, survives a reload, and splits again", ({ other, attribute }) => {
      const editor = tableEditor();
      const cells = cellPositions(editor);
      editor.commands.setCellSelection({ anchorCell: cells[0], headCell: cells[other] });
      expect(editor.commands.mergeCells()).toBe(true);
      expect(cellPositions(editor)).toHaveLength(3);

      const html = editor.getHTML();
      expect(html).toContain(`${attribute}="2"`);
      editor.commands.setContent(html);
      expect(editor.getHTML()).toBe(html);

      editor.commands.setTextSelection(cellPositions(editor)[0] + 2);
      expect(editor.commands.splitCell()).toBe(true);
      expect(cellPositions(editor)).toHaveLength(4);
      editor.destroy();
    });
  });
});
