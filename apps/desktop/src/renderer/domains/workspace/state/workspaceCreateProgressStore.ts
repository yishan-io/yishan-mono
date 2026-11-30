import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { DaemonEventPayload } from "../../../../shared/contracts/daemonEvents";

export type WorkspaceCreateProgressStatus = DaemonEventPayload<"workspace.create.progress">["status"];

export type WorkspaceCreateProgressStep = {
  id: string;
  label: string;
  status: WorkspaceCreateProgressStatus;
  message?: string;
};

export type WorkspaceCreateProgressEntry = {
  workspaceId: string;
  steps: WorkspaceCreateProgressStep[];
  updatedAt: string;
  isComplete: boolean;
};

type WorkspaceCreateProgressStoreState = {
  progressByWorkspaceId: Record<string, WorkspaceCreateProgressEntry>;
  startWorkspaceCreateProgress: (workspaceId: string) => void;
  applyWorkspaceCreateProgressEvent: (event: DaemonEventPayload<"workspace.create.progress">) => void;
  clearWorkspaceCreateProgress: (workspaceId: string) => void;
  reconcileHydratedWorkspaceCreateProgress: (
    workspaces: Array<Pick<WorkspaceRecord, "id" | "status" | "localPath">>,
  ) => void;
};

const DEFAULT_CREATE_STEPS: WorkspaceCreateProgressStep[] = [
  { id: "worktree", label: "Fetch & create worktree", status: "pending" },
  { id: "context", label: "Link project context", status: "pending" },
  { id: "setup", label: "Run setup script", status: "pending" },
  { id: "complete", label: "Prepare workspace", status: "pending" },
];

function createDefaultSteps(): WorkspaceCreateProgressStep[] {
  return DEFAULT_CREATE_STEPS.map((step) => ({ ...step }));
}

export const workspaceCreateProgressStore = create<WorkspaceCreateProgressStoreState>()(
  immer((set) => ({
    progressByWorkspaceId: {},
    startWorkspaceCreateProgress: (workspaceId) => {
      const normalizedWorkspaceId = workspaceId.trim();
      if (!normalizedWorkspaceId) {
        return;
      }

      set((state) => {
        state.progressByWorkspaceId[normalizedWorkspaceId] ??= {
          workspaceId: normalizedWorkspaceId,
          steps: createDefaultSteps(),
          updatedAt: new Date().toISOString(),
          isComplete: false,
        };
      });
    },
    applyWorkspaceCreateProgressEvent: (event) => {
      const workspaceId = event.workspaceId.trim();
      const stepId = event.stepId.trim();
      if (!workspaceId || !stepId) {
        return;
      }

      set((state) => {
        let record = state.progressByWorkspaceId[workspaceId];
        if (!record) {
          record = { workspaceId, steps: createDefaultSteps(), updatedAt: event.createdAt, isComplete: false };
          state.progressByWorkspaceId[workspaceId] = record;
        }
        const nextStep: WorkspaceCreateProgressStep = {
          id: stepId,
          label: event.label.trim() || stepId,
          status: event.status,
          message: event.message?.trim() || undefined,
        };
        const stepIndex = record.steps.findIndex((step) => step.id === stepId);
        if (stepIndex >= 0) record.steps[stepIndex] = nextStep;
        else record.steps.push(nextStep);
        record.updatedAt = event.createdAt;
      });
    },
    clearWorkspaceCreateProgress: (workspaceId) => {
      const normalizedWorkspaceId = workspaceId.trim();
      if (!normalizedWorkspaceId) {
        return;
      }

      set((state) => {
        delete state.progressByWorkspaceId[normalizedWorkspaceId];
      });
    },
    reconcileHydratedWorkspaceCreateProgress: (workspaces) => {
      set((state) => {
        for (const workspace of workspaces) {
          const normalizedWorkspaceId = workspace.id.trim();
          if (!normalizedWorkspaceId || workspace.status !== "active" || !workspace.localPath.trim()) {
            continue;
          }
          delete state.progressByWorkspaceId[normalizedWorkspaceId];
        }
      });
    },
  })),
);
