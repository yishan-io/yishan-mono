/**
 * pi event payloads are typed loosely until the native agent replaces the pi
 * chain; this is the one shape check their readers share.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
