// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Job, Run } from "@yishan-io/core/daemon/generated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RunDetail } from "./RunDetail";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/domains/agent", () => ({
  ScheduledRunChat: (props: { sessionId: string; workspaceId: string; cwd: string }) => (
    <div data-testid="scheduled-run-chat" data-props={JSON.stringify(props)} />
  ),
}));

const mocks = vi.hoisted(() => ({ openTerminal: vi.fn(), activateWorkspace: vi.fn() }));

vi.mock("@renderer/domains/terminal", () => ({
  terminalSessionStore: { getState: () => ({ open: mocks.openTerminal }) },
}));

vi.mock("@renderer/domains/workspace", () => ({
  workspaceStore: { getState: () => ({ activateWorkspace: mocks.activateWorkspace }) },
  useProject: (projectId: string) =>
    projectId === "project-1"
      ? { workspaces: [{ id: "primary-1", kind: "primary", localPath: "/repo", projectId: "project-1" }] }
      : undefined,
  projectPrimaryWorkspace: (project: { workspaces: Array<{ kind: string }> }) =>
    project.workspaces.find((workspace) => workspace.kind === "primary"),
}));

vi.mock("@renderer/ui/scheduled-job/JobRunStatusIcon", () => ({
  JobRunStatusIcon: () => null,
}));

const job = { id: "job-1", projectId: "project-1", name: "Nightly" } as Job;

const baseRun: Run = {
  id: "run-1",
  jobId: "job-1",
  projectId: "project-1",
  nodeId: "node-1",
  scheduledFor: "2026-07-22T00:00:00.000Z",
  trigger: "schedule",
  startedAt: "2026-07-22T00:00:01.000Z",
  finishedAt: "2026-07-22T00:00:02.000Z",
  status: "succeeded",
  responseBody: "printed output",
  errorCode: null,
  errorMessage: null,
  sessionId: null,
  agentKind: null,
  createdAt: "2026-07-22T00:00:00.000Z",
};

afterEach(() => {
  cleanup();
});

describe("RunDetail", () => {
  it("shows the conversation of a run that kept a session, in the project's primary workspace", () => {
    render(<RunDetail job={job} run={{ ...baseRun, sessionId: "session-1" }} onClose={vi.fn()} />);

    const chat = screen.getByTestId("scheduled-run-chat");
    expect(JSON.parse(chat.getAttribute("data-props") ?? "{}")).toMatchObject({
      sessionId: "session-1",
      workspaceId: "primary-1",
      cwd: "/repo",
    });
    expect(screen.queryByText("printed output")).toBeNull();
  });

  it("shows a Claude Code run's output and continues its session in a terminal of the primary workspace", () => {
    const claudeJob = { ...job, agentKind: "claude" } as Job;
    render(<RunDetail job={claudeJob} run={{ ...baseRun, sessionId: "claude-session" }} onClose={vi.fn()} />);

    expect(screen.getByText("printed output")).toBeTruthy();
    expect(screen.queryByTestId("scheduled-run-chat")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "scheduledJob.runs.resumeInTerminal" }));
    expect(mocks.openTerminal).toHaveBeenCalledWith({
      workspaceId: "primary-1",
      title: "Nightly",
      launchCommand: "claude --resume claude-session",
      agentKind: "claude",
    });
    expect(mocks.activateWorkspace).toHaveBeenCalledWith({ workspaceId: "primary-1", projectId: "project-1" });
  });

  it("opens a run by the agent it ran, not the one its job runs now", () => {
    const ysJob = { ...job, agentKind: "ys" } as Job;
    render(
      <RunDetail
        job={ysJob}
        run={{ ...baseRun, sessionId: "claude-session", agentKind: "claude" }}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("scheduled-run-chat")).toBeNull();
    expect(screen.getByRole("button", { name: "scheduledJob.runs.resumeInTerminal" })).toBeTruthy();
  });

  it("shows the output and error of a run without a session, and closes", () => {
    const onClose = vi.fn();
    render(
      <RunDetail job={job} run={{ ...baseRun, status: "failed", errorMessage: "exit status 1" }} onClose={onClose} />,
    );

    expect(screen.getByText("printed output")).toBeTruthy();
    expect(screen.getByText("exit status 1")).toBeTruthy();
    expect(screen.queryByTestId("scheduled-run-chat")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "common.actions.close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("says a run still going has no output yet", () => {
    render(<RunDetail job={job} run={{ ...baseRun, status: "running", responseBody: null }} onClose={vi.fn()} />);

    expect(screen.getByText("scheduledJob.runs.outputPending")).toBeTruthy();
  });
});
