import { getDaemonClient, getDaemonEvents } from "@/connection/connectionActions";
import { queryClient } from "@/queryClient";
import { useWorkspaceStore } from "@/state/workspaceStore";
import { workspaceQueryKeys } from "@/workspaces/queryKeys";
import { openSession, openWorkspace } from "@/workspaces/workspaceActions";

/** What the phone creates: a workspace on a new branch, with a ys session that starts on the text. */
export type NewWorkspaceInput = { projectId: string; branch: string; sourceBranch: string; prompt: string };

/** Why creating a workspace failed, as the daemon reports it. */
export class WorkspaceCreateError extends Error {}

type Created = { workspaceId: string; sessionId: string | null };

/** Waits for the create of one workspace to finish; events may come before its id is known. */
function waitForCreate(): { resolveId: (workspaceId: string) => Promise<Created>; stop: () => void } {
  const finished = new Map<string, Created | Error>();
  let waiting: { workspaceId: string; resolve: (value: Created) => void; reject: (error: Error) => void } | null = null;
  const settle = (workspaceId: string, result: Created | Error) => {
    if (waiting?.workspaceId !== workspaceId) {
      finished.set(workspaceId, result);
      return;
    }
    if (result instanceof Error) waiting.reject(result);
    else waiting.resolve(result);
  };
  const subscribe = getDaemonEvents();
  const stops = [
    subscribe("workspace.create.completed", (event) =>
      settle(event.workspaceId, {
        workspaceId: event.workspaceId,
        sessionId: event.taskRunStatus === "started" ? (event.taskRunSessionId ?? null) : null,
      }),
    ),
    subscribe("workspace.create.failed", (event) => settle(event.workspaceId, new WorkspaceCreateError(event.message))),
  ];
  return {
    resolveId: (workspaceId) =>
      new Promise<Created>((resolve, reject) => {
        const done = finished.get(workspaceId);
        if (done instanceof Error) reject(done);
        else if (done) resolve(done);
        else waiting = { workspaceId, resolve, reject };
      }),
    stop: () => {
      for (const stop of stops) stop();
    },
  };
}

/**
 * Creates a workspace with a ys session that starts working on the text, then
 * opens the workspace on that session. Resolves once the workspace is ready.
 */
export async function createWorkspaceWithAgent(nodeId: string, input: NewWorkspaceInput): Promise<void> {
  const wait = waitForCreate();
  try {
    const { id } = await getDaemonClient().call("workspace.create", {
      projectId: input.projectId,
      branch: input.branch,
      sourceBranch: input.sourceBranch,
      taskRun: { agentKind: "ys", prompt: input.prompt },
    });
    const created = await wait.resolveId(id);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.projects(nodeId) }),
      queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.ysSessions(nodeId) }),
    ]);
    if (created.sessionId) await openSession(nodeId, id, `ys:${created.sessionId}`);
    else await openWorkspace(nodeId, id);
    useWorkspaceStore.getState().setNewWorkspaceOpen(false);
  } finally {
    wait.stop();
  }
}

/** iOS shows no modal presented while another one is still closing. */
const DRAWER_CLOSE_MS = 350;

/** Shows or hides the new-workspace screen; from the drawer, it opens once the drawer has closed. */
export function showNewWorkspace(isOpen: boolean): void {
  const store = useWorkspaceStore.getState();
  if (!isOpen || !store.isDrawerOpen) {
    store.setNewWorkspaceOpen(isOpen);
    return;
  }
  store.setDrawerOpen(false);
  setTimeout(() => useWorkspaceStore.getState().setNewWorkspaceOpen(true), DRAWER_CLOSE_MS);
}
