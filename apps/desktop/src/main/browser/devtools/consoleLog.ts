import type { PageConsoleEntry, PageConsoleLevel } from "../../../shared/contracts/desktopBridge/devtools";
import { BoundedLog, newest } from "./boundedLog";

/** CDP `Runtime.RemoteObject`, the parts read here. */
type RemoteObject = {
  type?: string;
  subtype?: string;
  value?: unknown;
  unserializableValue?: string;
  description?: string;
  preview?: { overflow?: boolean; properties?: { name: string; type?: string; value?: string }[] };
};

type CallFrame = { functionName?: string; url?: string; lineNumber?: number; columnNumber?: number };
type StackTrace = { callFrames?: CallFrame[] };

/** Messages Yishan's own page scripts print (the element picker); they are not the page's. */
const OWN_MESSAGE_PREFIX = '{"type":"yishan-';

/** Stack frames kept per entry. */
const MAX_FRAMES = 6;

/** Longest text kept per entry. */
const MAX_TEXT_LENGTH = 2000;

const CONSOLE_LEVELS: Record<string, PageConsoleLevel> = {
  debug: "debug",
  trace: "debug",
  error: "error",
  assert: "error",
  warning: "warning",
};

const LOG_LEVELS: Record<string, PageConsoleLevel> = {
  verbose: "debug",
  info: "info",
  warning: "warning",
  error: "error",
};

/**
 * The entry a CDP event makes (`Runtime.consoleAPICalled`,
 * `Runtime.exceptionThrown`, `Log.entryAdded`); undefined for other events
 * and for Yishan's own messages.
 */
export function consoleEntryFrom(method: string, params: unknown, load: number): PageConsoleEntry | undefined {
  const event = (params ?? {}) as Record<string, unknown>;
  if (method === "Runtime.consoleAPICalled") return fromConsoleCall(event, load);
  if (method === "Runtime.exceptionThrown") return fromException(event, load);
  if (method === "Log.entryAdded") return fromLogEntry(event, load);
  return undefined;
}

function fromConsoleCall(event: Record<string, unknown>, load: number): PageConsoleEntry | undefined {
  const args = Array.isArray(event.args) ? (event.args as RemoteObject[]) : [];
  const text = formatConsoleArgs(args);
  if (text.startsWith(OWN_MESSAGE_PREFIX)) return undefined;
  const type = typeof event.type === "string" ? event.type : "log";
  const level = CONSOLE_LEVELS[type] ?? "info";
  const stackTrace = event.stackTrace as StackTrace | undefined;
  const top = stackTrace?.callFrames?.[0];
  return {
    level,
    source: "console",
    text: clip(type === "assert" ? `Assertion failed: ${text}` : text),
    ...location(top?.url, top?.lineNumber, top?.columnNumber),
    stack: level === "error" || level === "warning" || type === "trace" ? formatStack(stackTrace) : undefined,
    timestamp: numberOr(event.timestamp, Date.now()),
    load,
  };
}

function fromException(event: Record<string, unknown>, load: number): PageConsoleEntry {
  const details = (event.exceptionDetails ?? {}) as Record<string, unknown>;
  const exception = details.exception as RemoteObject | undefined;
  const [first = "", ...rest] = (exception?.description ?? String(details.text ?? "Uncaught exception")).split("\n");
  const ownStack = rest
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_FRAMES)
    .join("\n");
  return {
    level: "error",
    source: "exception",
    text: clip(first),
    ...location(details.url, details.lineNumber, details.columnNumber),
    stack: ownStack || formatStack(details.stackTrace as StackTrace | undefined),
    timestamp: numberOr(event.timestamp, Date.now()),
    load,
  };
}

function fromLogEntry(event: Record<string, unknown>, load: number): PageConsoleEntry {
  const entry = (event.entry ?? {}) as Record<string, unknown>;
  return {
    level: LOG_LEVELS[String(entry.level)] ?? "info",
    source: typeof entry.source === "string" ? entry.source : "other",
    text: clip(String(entry.text ?? "")),
    ...location(entry.url, entry.lineNumber, undefined),
    stack: formatStack(entry.stackTrace as StackTrace | undefined),
    timestamp: numberOr(entry.timestamp, Date.now()),
    load,
  };
}

/** The console arguments as the console shows them, with `%s`-style substitutions applied. */
export function formatConsoleArgs(args: RemoteObject[]): string {
  const [first, ...rest] = args;
  if (!first) return "";
  if (first.type !== "string" || typeof first.value !== "string" || !first.value.includes("%")) {
    return args.map(formatRemoteObject).join(" ");
  }
  const remaining = [...rest];
  const formatted = first.value.replace(/%([sdifoOc%])/g, (match, specifier: string) => {
    if (specifier === "%") return "%";
    const arg = remaining.shift();
    if (!arg) return match;
    if (specifier === "c") return "";
    if (specifier === "d" || specifier === "i") return String(Math.trunc(Number(arg.value)));
    if (specifier === "f") return String(Number(arg.value));
    return formatRemoteObject(arg);
  });
  return [formatted, ...remaining.map(formatRemoteObject)].join(" ");
}

/** One value as text: primitives as they are, objects through their preview. */
export function formatRemoteObject(object: RemoteObject): string {
  if (object.unserializableValue) return object.unserializableValue;
  switch (object.type) {
    case "string":
      return String(object.value);
    case "undefined":
      return "undefined";
    case "number":
    case "boolean":
    case "bigint":
      return String(object.value ?? object.description);
    case "object": {
      if (object.subtype === "null") return "null";
      if (object.subtype === "error") return object.description ?? "Error";
      return formatPreview(object) ?? object.description ?? "Object";
    }
    default:
      return object.description ?? String(object.value ?? "");
  }
}

function formatPreview(object: RemoteObject): string | undefined {
  const properties = object.preview?.properties;
  if (!properties) return undefined;
  const more = object.preview?.overflow ? ", …" : "";
  if (object.subtype === "array") return `[${properties.map((p) => previewValue(p)).join(", ")}${more}]`;
  const body = properties.map((p) => `${p.name}: ${previewValue(p)}`).join(", ");
  const name = object.description && object.description !== "Object" ? `${object.description} ` : "";
  return `${name}{${body}${more}}`;
}

function previewValue(property: { type?: string; value?: string }): string {
  return property.type === "string" ? JSON.stringify(property.value ?? "") : (property.value ?? "");
}

function formatStack(stackTrace: StackTrace | undefined): string | undefined {
  const frames = stackTrace?.callFrames?.slice(0, MAX_FRAMES) ?? [];
  if (frames.length === 0) return undefined;
  return frames
    .map((frame) => {
      const where = `${frame.url || "<anonymous>"}:${(frame.lineNumber ?? 0) + 1}:${(frame.columnNumber ?? 0) + 1}`;
      return frame.functionName ? `at ${frame.functionName} (${where})` : `at ${where}`;
    })
    .join("\n");
}

/** CDP lines and columns are 0-based; entries report them 1-based. */
function location(url: unknown, line: unknown, column: unknown): Pick<PageConsoleEntry, "url" | "line" | "column"> {
  if (typeof url !== "string" || !url) return {};
  return {
    url,
    line: typeof line === "number" ? line + 1 : undefined,
    column: typeof column === "number" ? column + 1 : undefined,
  };
}

function clip(text: string): string {
  return text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}…` : text;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" ? value : fallback;
}

export type ConsoleQuery = { levels?: PageConsoleLevel[]; includeEarlierLoads?: boolean; limit?: number };

/** The page's recent console entries. */
export class ConsoleLog {
  private readonly log: BoundedLog<PageConsoleEntry>;

  constructor(capacity = 500) {
    this.log = new BoundedLog(capacity);
  }

  add(entry: PageConsoleEntry): void {
    this.log.push(entry);
  }

  query(query: ConsoleQuery, currentLoad: number): { entries: PageConsoleEntry[]; omitted: number } {
    const levels = query.levels && query.levels.length > 0 ? new Set(query.levels) : undefined;
    const matching = this.log
      .values()
      .filter(
        (entry) => (query.includeEarlierLoads || entry.load === currentLoad) && (!levels || levels.has(entry.level)),
      );
    const { items, omitted } = newest(matching, query.limit ?? 50);
    return { entries: items, omitted };
  }
}
