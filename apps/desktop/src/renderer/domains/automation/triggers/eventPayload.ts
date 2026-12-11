export type PayloadRow = { key: string; value: string };

/**
 * The facts of an event as rows to show: its plain values (text, numbers, booleans) in the order the daemon sent
 * them. Ids are left out; the run links to the workspace and the session itself.
 */
export function eventPayloadRows(payload: unknown): PayloadRow[] {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return [];
  const rows: PayloadRow[] = [];
  for (const [key, value] of Object.entries(payload)) {
    if (/Id$/.test(key) || key === "id") continue;
    if (typeof value === "string" && value === "") continue;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      rows.push({ key, value: String(value) });
    }
  }
  return rows;
}

/** A few words naming what an event was about (its title or type, or the webhook it came through), or empty. */
export function eventSummary(payload: unknown): string {
  const rows = eventPayloadRows(payload);
  const rowValue = (key: string) => rows.find((row) => row.key === key)?.value;
  return rowValue("title") ?? rowValue("type") ?? rowValue("hook") ?? "";
}
