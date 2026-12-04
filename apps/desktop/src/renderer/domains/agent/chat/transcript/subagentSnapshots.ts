import { trimSubagentLiveTranscripts } from "../agentChatRetention";
import type { AgentMessage } from "../agentChatTypes";
import { type SubagentRuns, collectSubagentRuns } from "../subagentRuns";
import { buildTranscriptRows } from "./rows";
import type { SubagentSnapshot, SubagentSnapshotOptions } from "./subagentSnapshots.types";

/** What a parent session knows about whether its sub-agents still run. */
export type SubagentParent = {
  subagentRuns: SubagentRuns;
  subagentSessionEndedAtMs: number | null;
  state: string;
};

/** Trims the reported child transcripts and builds what each one shows. */
export function composeSubagentSnapshots(
  transcripts: Record<string, AgentMessage[]>,
  previous: Record<string, SubagentSnapshot>,
  parent: SubagentParent,
  metadata: SubagentSnapshotOptions["metadata"] = {},
): Record<string, SubagentSnapshot> {
  return Object.fromEntries(
    Object.entries(trimSubagentLiveTranscripts(transcripts)).map(([childSessionId, messages]) => {
      const prior = previous[childSessionId];
      const reported = metadata[childSessionId];
      const activity = resolveActivity(parent, childSessionId, reported?.status, prior?.activity);
      const snapshot: SubagentSnapshot = {
        childSessionId,
        messages,
        rows: buildSnapshotRows(messages, activity, prior?.rows),
        activity,
        status: reported?.status,
        thinkingLevel: reported?.thinkingLevel ?? prior?.thinkingLevel,
        model: reported?.model ?? prior?.model,
      };
      return [childSessionId, snapshot];
    }),
  );
}

/** Updates the snapshots whose activity changed; the others keep their identity. */
export function refreshSubagentSnapshotActivity(
  snapshots: Record<string, SubagentSnapshot>,
  parent: SubagentParent,
): Record<string, SubagentSnapshot> {
  let next = snapshots;
  for (const [childSessionId, snapshot] of Object.entries(snapshots)) {
    const activity = resolveActivity(parent, childSessionId, snapshot.status, snapshot.activity);
    if (snapshot.activity === activity) continue;
    if (next === snapshots) next = { ...snapshots };
    next[childSessionId] = {
      ...snapshot,
      activity,
      rows: buildSnapshotRows(snapshot.messages, activity, snapshot.rows),
    };
  }
  return next;
}

function resolveActivity(
  { subagentRuns, subagentSessionEndedAtMs: endedAtMs, state }: SubagentParent,
  childSessionId: string,
  status: SubagentSnapshot["status"],
  previous?: SubagentSnapshot["activity"],
): SubagentSnapshot["activity"] {
  const run = subagentRuns[childSessionId];
  if (run?.isComplete) return "terminal";
  if (state === "error") return "interrupted";
  if (run) return "running";
  if (endedAtMs !== null && (status === "running" || previous === "running")) return "interrupted";
  return endedAtMs === null && status === "running" ? "running" : "unknown";
}

function buildSnapshotRows(
  messages: AgentMessage[],
  activity: SubagentSnapshot["activity"],
  previousRows: SubagentSnapshot["rows"] | undefined,
) {
  return buildTranscriptRows({
    messages,
    isWorking: activity === "running",
    subagentRuns: collectSubagentRuns(messages, null),
    previousRows,
  });
}
