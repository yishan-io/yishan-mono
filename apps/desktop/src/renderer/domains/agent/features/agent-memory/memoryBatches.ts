import type { MemoryChangeView } from "@shared/contracts/generated/daemon";

/** The changes of one batch: what one save, one extraction or one undo did. */
export type MemoryBatch = {
  batchId: string;
  at: number;
  actor: string;
  changes: MemoryChangeView[];
  /** True while some change of the batch is not undone; undoing an undo redoes it. */
  undoable: boolean;
};

/** Groups history changes, newest first, into batches, newest first. */
export function groupMemoryBatches(changes: MemoryChangeView[]): MemoryBatch[] {
  const batches: MemoryBatch[] = [];
  const byId = new Map<string, MemoryBatch>();
  for (const change of changes) {
    let batch = byId.get(change.batchId);
    if (!batch) {
      batch = { batchId: change.batchId, at: change.at, actor: change.actor, changes: [], undoable: false };
      byId.set(change.batchId, batch);
      batches.push(batch);
    }
    batch.changes.push(change);
    if (!change.undoneBy) {
      batch.undoable = true;
    }
  }
  return batches;
}
