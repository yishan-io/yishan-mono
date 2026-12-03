import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import { act } from "@testing-library/react";

const bus = createDaemonEventTestBus();

/** Stands in for the daemon event stream: `vi.mock("@renderer/transport/daemon/events", () => import(this file))`. */
export const subscribeDaemonEvent = bus.subscribe;

/** Reports file changes as the daemon would; no paths means anything may have changed. */
export function emitFilesChanged(workspaceId: string, changedRelativePaths?: string[]): void {
  act(() => bus.emit("workspace.files.changed", { workspaceId, workspaceWorktreePath: "", changedRelativePaths }));
}
