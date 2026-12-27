/** `**bold**` within one line. Split on it and every second part is bold. */
export const BOLD = /\*\*(\S(?:.*?\S)?)\*\*/g;

export function withoutBold(text: string): string {
  return text.replace(BOLD, "$1");
}
