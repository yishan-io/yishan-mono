import type { WorkspaceItem } from "../workspaceTypes";
import { workspaceStore } from "./workspaceStore";

/**
 * Test seeding for workspace data (workspaces and local folders). Tests call
 * these instead of writing the workspace store, so the data source behind
 * the workspace lookups can change without touching them.
 */
export function seedWorkspaces(workspaces: WorkspaceItem[]): void {
  workspaceStore.setState({ workspaces });
}

/** Clears seeded workspaces. */
export function resetSeededWorkspaces(): void {
  workspaceStore.setState({ workspaces: [] });
}
