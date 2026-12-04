/**
 * pi event payloads are typed loosely until the native agent replaces the pi
 * chain; this is the one shape check their readers share.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Narrows a Pi value to text with something in it. */
export function isNonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
