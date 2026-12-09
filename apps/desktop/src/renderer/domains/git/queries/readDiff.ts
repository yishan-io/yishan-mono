import { daemonClient } from "@renderer/transport/daemon";
import { type DiffSource, readFileDiff } from "@yishan-io/core/git";

type DiffInput = { workspaceId: string; path: string; source: DiffSource };
type DiffContent = { oldContent: string; newContent: string };

/** Reads both sides of one file's diff. */
export function readDiff(input: DiffInput): Promise<DiffContent> {
  return readFileDiff(daemonClient, input);
}
