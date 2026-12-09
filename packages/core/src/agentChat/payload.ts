/**
 * Agent payloads (tool arguments, details, thinking signatures) are typed loosely;
 * these are the shape checks their readers share.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Narrows a Pi value to text with something in it. */
export function isNonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
