import { Children, isValidElement, type ReactNode } from "react";
import { Bullets, Steps, Tip, Ui } from "@/features/billing/components/HelpText";

/** The plain text of a help topic's JSX, with its lists numbered or bulleted. */
export function nodeToText(node: ReactNode): string {
  return blockText(node)
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function blockText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(blockText).join("");
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) {
    return "";
  }
  const { children } = node.props;
  if (node.type === Steps || node.type === Bullets) {
    const lines = Children.toArray(children).map(
      (item, index) => `${node.type === Steps ? `${index + 1}.` : "-"} ${blockText(item).trim()}\n`,
    );
    return `\n${lines.join("")}`;
  }
  const text = blockText(children);
  if (node.type === Ui) {
    return `"${text}"`;
  }
  return node.type === "p" || node.type === Tip ? `${text}\n` : text;
}
