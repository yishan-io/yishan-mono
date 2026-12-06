// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import type { Job, Run } from "@shared/contracts/generated/daemon";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../../../session/state/sessionStore";
import { RunsSidebar } from "./RunsSidebar";

const initialSessionState = sessionStore.getState();

vi.mock("@mui/material", async (importOriginal) => {
  const material = await importOriginal<typeof import("@mui/material")>();

  return {
    ...material,
    Tooltip: ({ title, children }: { title: string; children: React.ReactNode }) => (
      <span data-testid="tooltip" data-title={title}>
        {children}
      </span>
    ),
  };
});

const mocked = vi.hoisted(() => ({
  listRuns: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "scheduledJob.listRuns": mocked.listRuns });
});

vi.mock("@renderer/ui/scheduled-job/JobRunStatusIcon", () => ({
  JobRunStatusIcon: ({ status, size }: { status: string; size: number }) => (
    <span data-testid="scheduled-job-run-status-icon" data-size={size} data-status={status} />
  ),
}));

const job: Job = {
  id: "job-1",
  projectId: "project-1",
  nodeId: "node-1",
  name: "Nightly digest",
  agentKind: "unknown-agent",
  prompt: "Send digest",
  model: null,
  command: null,
  cronExpression: "0 0 * * *",
  timezone: "UTC",
  timeoutSeconds: 300,
  status: "active",
  nextRunAt: "2026-07-23T00:00:00.000Z",
  lastScheduledFor: null,
  lastRunAt: null,
  lastRunStatus: null,
  lastErrorCode: null,
  lastErrorMessage: null,
  createdAt: "2026-07-01T00:00:00.000Z",
  updatedAt: "2026-07-01T00:00:00.000Z",
};

const run: Run = {
  id: "run-1",
  jobId: "job-1",
  projectId: "project-1",
  nodeId: "node-1",
  scheduledFor: "2026-07-22T00:00:00.000Z",
  startedAt: "2026-07-22T00:00:01.000Z",
  finishedAt: "2026-07-22T00:00:02.000Z",
  status: "failed",
  responseBody: null,
  errorCode: null,
  errorMessage: null,
  sessionId: null,
  agentKind: null,
  trigger: "schedule",
  createdAt: "2026-07-22T00:00:00.000Z",
};

afterEach(() => {
  sessionStore.setState(initialSessionState, true);
  cleanup();
  vi.clearAllMocks();
});

describe("RunsSidebar", () => {
  it("shows the translated run label beside a 13px icon without a status tooltip", async () => {
    mocked.listRuns.mockResolvedValueOnce([run]);

    renderWithQueryClient(<RunsSidebar job={job} selectedRunId={null} onSelectRun={vi.fn()} />);

    expect(await screen.findByText("scheduledJob.runs.status.failed")).toBeTruthy();
    const icon = screen.getByTestId("scheduled-job-run-status-icon");
    expect(icon.getAttribute("data-size")).toBe("13");
    expect(icon.closest("[data-testid='tooltip']")).toBeNull();
    expect(mocked.listRuns).toHaveBeenCalledWith({ jobId: "job-1", limit: 20 });
  });

  it("selects a run when its entry is clicked and marks the selected one", async () => {
    mocked.listRuns.mockResolvedValueOnce([run]);
    const onSelectRun = vi.fn();

    renderWithQueryClient(<RunsSidebar job={job} selectedRunId="run-1" onSelectRun={onSelectRun} />);

    const entry = (await screen.findByText("scheduledJob.runs.status.failed")).closest("button");
    expect(entry?.getAttribute("aria-pressed")).toBe("true");
    if (entry) fireEvent.click(entry);
    expect(onSelectRun).toHaveBeenCalledWith("run-1");
  });
});
