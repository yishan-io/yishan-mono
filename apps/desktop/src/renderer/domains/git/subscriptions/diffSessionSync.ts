import { startPathSessionSync } from "@renderer/domains/files";
import { readDiff } from "../queries/readDiff";
import { type DiffSession, diffSessionStore, isMultiFileDiff } from "../state/diffSessionStore";

/** Reads one session's diff again; a failed read leaves the content as it is until the next change. */
async function refreshDiff(session: DiffSession): Promise<void> {
  try {
    const { oldContent, newContent } = await readDiff(session);
    diffSessionStore.getState().setContent(session.key, { oldContent, newContent });
  } catch {
    // Best-effort, see above.
  }
}

/** Keeps diff sessions in step with the repository, the file tree and the workspace list. */
export function startDiffSessionSync(): () => void {
  return startPathSessionSync(diffSessionStore, {
    read: refreshDiff,
    // A multi-file diff keeps the content it was opened with: its label is not a path to read.
    canRead: (session) => !isMultiFileDiff(session),
  });
}
