import { INSPECT_MESSAGE_TYPE } from "./inspectScripts";

type Box = { left: number; top: number; width: number; height: number };

/** An element the user picked on a page, as the inspect script reports it. */
export type PickedElement = {
  tag: string;
  id: string;
  classes: string[];
  xpath: string;
  selector: string;
  text: string;
  html: string;
  styles: Record<string, string>;
  rect: Box;
  viewport: { width: number; height: number };
};

/** The page an element was picked on. */
export type PickedPage = { url: string; title: string };

/** The longest label an attachment chip shows. */
const MAX_LABEL_LENGTH = 48;

/** Reads the inspect script's console message; undefined for any other message. */
export function parsePickedElement(message: string | undefined): PickedElement | undefined {
  if (!message?.startsWith("{")) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(message);
  } catch {
    return undefined;
  }

  if (!isRecord(data) || data.type !== INSPECT_MESSAGE_TYPE) return undefined;
  if (typeof data.tag !== "string" || !isBox(data.rect) || !isRecord(data.viewport)) return undefined;
  return {
    tag: data.tag,
    id: stringOf(data.id),
    classes: Array.isArray(data.classes) ? data.classes.filter((name) => typeof name === "string") : [],
    xpath: stringOf(data.xpath),
    selector: stringOf(data.selector),
    text: stringOf(data.text),
    html: stringOf(data.html),
    styles: isRecord(data.styles) ? stringEntries(data.styles) : {},
    rect: data.rect,
    viewport: { width: numberOf(data.viewport.width), height: numberOf(data.viewport.height) },
  };
}

/** A short name for the element: `tag#id.class`. */
export function labelOf(element: PickedElement): string {
  const id = element.id ? `#${element.id}` : "";
  const classes = element.classes
    .slice(0, 2)
    .map((name) => `.${name}`)
    .join("");
  const label = `${element.tag}${id}${classes}`;
  return label.length > MAX_LABEL_LENGTH ? `${label.slice(0, MAX_LABEL_LENGTH - 1)}…` : label;
}

/** What the agent is told about the element: where it is, how it looks, its markup. */
export function describePickedElement(element: PickedElement, page: PickedPage): string {
  const { rect, viewport } = element;
  const lines = [
    `Element \`${labelOf(element)}\` on ${page.title ? `"${page.title}" ` : ""}(${page.url || "blank page"})`,
    `Selector: ${element.selector || "(none)"}`,
    `XPath: ${element.xpath || "(none)"}`,
    `Box: ${rect.width}×${rect.height} at (${rect.left}, ${rect.top}) in a ${viewport.width}×${viewport.height} viewport`,
  ];
  if (element.text) lines.push(`Text: ${element.text}`);
  const styles = Object.entries(element.styles).map(([name, value]) => `${name}: ${value}`);
  if (styles.length > 0) lines.push(`Computed styles: ${styles.join("; ")}`);
  if (element.html) lines.push("HTML:", "```html", element.html, "```");
  return lines.join("\n");
}

/**
 * The part of the element inside the viewport, to capture; undefined when
 * none of it is visible.
 */
export function visibleBoxOf(element: PickedElement): Box | undefined {
  const { rect, viewport } = element;
  const left = Math.max(0, rect.left);
  const top = Math.max(0, rect.top);
  const right = Math.min(viewport.width, rect.left + rect.width);
  const bottom = Math.min(viewport.height, rect.top + rect.height);
  if (right <= left || bottom <= top) return undefined;
  return { left, top, width: right - left, height: bottom - top };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBox(value: unknown): value is Box {
  return (
    isRecord(value) &&
    typeof value.left === "number" &&
    typeof value.top === "number" &&
    typeof value.width === "number" &&
    typeof value.height === "number"
  );
}

function stringOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numberOf(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

function stringEntries(record: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(record).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}
