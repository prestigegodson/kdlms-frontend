import { BOLD } from "@/features/agent/boldText";

interface Block {
  type: "p" | "ul" | "ol";
  start?: number;
  lines: string[];
}

function toBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | undefined;
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      current = undefined;
      continue;
    }
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*(\d{1,3})\.\s+(.*)$/.exec(line);
    const type = bullet ? "ul" : numbered ? "ol" : "p";
    if (!current || current.type !== type) {
      current = { type, start: numbered ? Number(numbered[1]) : undefined, lines: [] };
      blocks.push(current);
    }
    current.lines.push(bullet ? bullet[1] : numbered ? numbered[2] : line);
  }
  return blocks;
}

function Bold({ text }: { text: string }) {
  return text.split(BOLD).map((part, index) =>
    index % 2 === 1 ? (
      <strong key={index} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

/**
 * An Agent reply: paragraphs, lists and bold. Anything else, HTML and links included, shows as typed,
 * because the model's output is never trusted.
 */
export function AgentText({ text }: { text: string }) {
  return (
    <div className="space-y-3 break-words">
      {toBlocks(text).map(({ type, start, lines }, index) => {
        if (type === "p") {
          return (
            <p key={index} className="whitespace-pre-line">
              <Bold text={lines.join("\n")} />
            </p>
          );
        }
        const List = type;
        return (
          <List
            key={index}
            start={start}
            className={`space-y-1 pl-6 ${type === "ul" ? "list-disc" : "list-decimal"}`}
          >
            {lines.map((line, item) => (
              <li key={item}>
                <Bold text={line} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
