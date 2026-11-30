import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";

/**
 * Builds a stand-in for state/workspaceLookups over test-owned data, for
 * tests that mock the workspace store with their own state. Register it with
 *   vi.mock("<path>/domains/workspace/state/workspaceLookups", async () =>
 *     (await import("<path>/domains/workspace/state/workspaceLookups.testUtils"))
 *       .createWorkspaceLookupsMock(() => state.workspaces));
 */
export function createWorkspaceLookupsMock(readWorkspaces: () => WorkspaceRecord[] | undefined) {
  const workspaces = () => readWorkspaces() ?? [];
  const workspace = (id: string | null | undefined) => (id ? workspaces().find((item) => item.id === id) : undefined);
  const byPath = (path: string | null | undefined) => {
    const trimmed = path?.trim();
    return trimmed ? workspaces().find((item) => item.localPath?.trim() === trimmed) : undefined;
  };
  return {
    getWorkspaces: workspaces,
    useWorkspaces: workspaces,
    getWorkspace: workspace,
    useWorkspace: workspace,
    getWorkspaceByWorktreePath: byPath,
  };
}
