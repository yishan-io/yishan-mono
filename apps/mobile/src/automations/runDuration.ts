import { formatTurnDuration } from "@yishan-io/core/agentChat";
import type { AutomationRun } from "@yishan-io/core/daemon/generated";

/** How long a finished run took, such as "1m 5s"; null for one that did not start or has not ended. */
export function runDuration({ startedAt, finishedAt }: Pick<AutomationRun, "startedAt" | "finishedAt">): string | null {
  if (!startedAt || !finishedAt) return null;
  const elapsed = Date.parse(finishedAt) - Date.parse(startedAt);
  return Number.isNaN(elapsed) ? null : formatTurnDuration(Math.max(0, elapsed));
}
