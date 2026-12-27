import type { Page } from "@/api/types";

/** Leaves room under runAgent's 8,000-character limit for a heading. */
const MAX_LIST_CHARACTERS = 7_000;
const MAX_PAGES = 10;
export const PAGE_SIZE = 200;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** A failure whose message is safe and useful to the model, and to the user on a card. */
export class ToolError extends Error {}

export type Args = Record<string, unknown>;

/** What a badly escaped backslash in the model's maths turns into. Tabs and new lines are fine. */
// eslint-disable-next-line no-control-regex
const BROKEN_ESCAPE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]|\\u[0-9a-f]{4}/i;

export function optionalText(args: Args, key: string, maxLength = 200): string | undefined {
  const value = args[key];
  if (value === undefined || value === null || (typeof value === "string" && !value.trim())) {
    return undefined;
  }
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new ToolError(`${key} must be text of at most ${maxLength} characters.`);
  }
  if (BROKEN_ESCAPE.test(value)) {
    throw new ToolError(
      `${key} has a broken character. Write each LaTeX backslash as \\\\ in JSON.`,
    );
  }
  return value.trim();
}

export function requiredText(args: Args, key: string, maxLength = 200): string {
  return required(optionalText(args, key, maxLength), key);
}

export function requiredEmail(args: Args, key: string): string {
  const email = requiredText(args, key, 254);
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    throw new ToolError(`${key} is not a valid email address.`);
  }
  return email;
}

/** Ids go into request paths, so anything but a UUID is refused. */
export function optionalId(args: Args, key: string): string | undefined {
  const value = optionalText(args, key);
  if (value !== undefined && !UUID.test(value)) {
    throw new ToolError(`${key} must be an id from a look-up tool.`);
  }
  return value;
}

export function requiredId(args: Args, key: string): string {
  return required(optionalId(args, key), key);
}

export function optionalIds(args: Args, key: string): string[] | undefined {
  const value = args[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (!Array.isArray(value) || value.some((id) => typeof id !== "string" || !UUID.test(id))) {
    throw new ToolError(`${key} must be a list of ids from a look-up tool.`);
  }
  return Array.from(new Set(value as string[]));
}

export function requiredIds(args: Args, key: string): string[] {
  const ids = required(optionalIds(args, key), key);
  if (ids.length === 0) {
    throw new ToolError(`${key} is empty.`);
  }
  return ids;
}

export function optionalNumber(
  args: Args,
  key: string,
  min: number,
  max: number,
): number | undefined {
  const value = args[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new ToolError(`${key} must be a number from ${min} to ${max}.`);
  }
  return value;
}

export function optionalFlag(args: Args, key: string): boolean | undefined {
  const value = args[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== "boolean") {
    throw new ToolError(`${key} must be true or false.`);
  }
  return value;
}

export function optionalChoice<T extends string>(
  args: Args,
  key: string,
  values: readonly T[],
): T | undefined {
  const value = optionalText(args, key);
  if (value !== undefined && !values.includes(value as T)) {
    throw new ToolError(`${key} must be one of: ${values.join(", ")}.`);
  }
  return value as T | undefined;
}

export function optionalDate(args: Args, key: string): string | undefined {
  const value = optionalText(args, key);
  if (value === undefined) {
    return undefined;
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(date.getTime()) ||
    !date.toISOString().startsWith(value)
  ) {
    throw new ToolError(`${key} must be a real date, written YYYY-MM-DD.`);
  }
  return value;
}

export function requiredDate(args: Args, key: string): string {
  return required(optionalDate(args, key), key);
}

/** "HH:mm". */
export function optionalTime(args: Args, key: string): string | undefined {
  const value = optionalText(args, key);
  if (value !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new ToolError(`${key} must be a 24-hour time, written HH:mm.`);
  }
  return value;
}

/** A list of texts, without the blank ones. */
export function optionalTexts(args: Args, key: string, maxItems: number, maxLength: number) {
  const value = args[key] ?? [];
  if (!Array.isArray(value) || value.length > maxItems) {
    throw new ToolError(`${key} must be a list of at most ${maxItems} texts.`);
  }
  return value
    .map((item: unknown) => optionalText({ [key]: item }, key, maxLength))
    .filter((item): item is string => item !== undefined);
}

export function optionalObjects(args: Args, key: string, maxItems: number): Args[] {
  const value = args[key] ?? [];
  if (
    !Array.isArray(value) ||
    value.length > maxItems ||
    value.some((item) => typeof item !== "object" || item === null || Array.isArray(item))
  ) {
    throw new ToolError(`${key} must be a list of at most ${maxItems} objects.`);
  }
  return value as Args[];
}

export function optionalTerms(args: Args, key: string): number[] | undefined {
  const value = args[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (!Array.isArray(value) || value.length === 0 || value.some((n) => ![1, 2, 3].includes(n))) {
    throw new ToolError(`${key} must be a list of term numbers from 1 to 3.`);
  }
  return Array.from(new Set(value as number[])).sort();
}

export function required<T>(value: T | undefined, key: string): T {
  if (value === undefined) {
    throw new ToolError(`${key} is required. Ask the user if you don't know it.`);
  }
  return value;
}

/** A JSON schema for a tool's arguments. */
export function schema(
  properties: Record<string, Record<string, unknown>>,
  requiredKeys: string[] = [],
): Record<string, unknown> {
  return { type: "object", properties, required: requiredKeys, additionalProperties: false };
}

export const text = (description: string) => ({ type: "string", description });
export const flag = (description: string) => ({ type: "boolean", description });
export const number = (description: string) => ({ type: "number", description });
export const choice = (values: readonly string[], description: string) => ({
  type: "string",
  enum: values,
  description,
});
export const ids = (description: string) => ({
  type: "array",
  items: { type: "string" },
  description,
});
export const texts = (description: string) => ({
  type: "array",
  items: { type: "string" },
  description,
});
export const objects = (item: Record<string, unknown>, description: string) => ({
  type: "array",
  items: item,
  description,
});
export const terms = (description: string) => ({
  type: "array",
  items: { type: "integer", enum: [1, 2, 3] },
  description,
});

/** One record as a line for the model. Only the named fields are ever sent. */
export function line(fields: Record<string, string | number | boolean | null | undefined>): string {
  return Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${key}: ${String(value).replace(/\s+/g, " ")}`)
    .join(" | ");
}

/** Whole lines only, saying how many didn't fit. */
export function list(lines: string[], none: string): string {
  if (lines.length === 0) {
    return none;
  }
  const shown: string[] = [];
  let size = 0;
  for (const entry of lines) {
    size += entry.length + 1;
    if (size > MAX_LIST_CHARACTERS) {
      break;
    }
    shown.push(entry);
  }
  const hidden = lines.length - shown.length;
  return hidden > 0
    ? `${shown.join("\n")}\n${hidden} more not shown. Narrow the search to see them.`
    : shown.join("\n");
}

/** Every row of a list the API pages, for the short ones only: classrooms, subjects, teachers. */
export async function everyPage<T>(load: (page: number) => Promise<Page<T>>): Promise<T[]> {
  const first = await load(0);
  const rows = [...first.content];
  for (let page = 1; page < Math.min(first.totalPages, MAX_PAGES); page++) {
    rows.push(...(await load(page)).content);
  }
  return rows;
}

/** Enough to tell two people with the same name apart: "ad***@gmail.com". */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  return at < 1 ? "***" : `${email.slice(0, Math.min(2, at - 1))}***${email.slice(at)}`;
}

export function matches(search: string | undefined, ...values: (string | undefined)[]): boolean {
  const target = values.join(" ").toLowerCase();
  return (search ?? "")
    .toLowerCase()
    .split(/\s+/)
    .every((word) => target.includes(word));
}

export function sentenceList(items: (string | number)[]): string {
  return items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
