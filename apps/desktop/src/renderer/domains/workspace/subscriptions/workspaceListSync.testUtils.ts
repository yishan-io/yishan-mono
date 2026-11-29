import { onTestFinished } from "vitest";
import { startWorkspaceListSync } from "./workspaceListSync";

/**
 * Starts the workspace list subscription for one test, from the list seeded
 * so far, as the app runs it. The query cache calls it synchronously on
 * every change.
 */
export function followWorkspaceListChanges(): void {
  onTestFinished(startWorkspaceListSync());
}
