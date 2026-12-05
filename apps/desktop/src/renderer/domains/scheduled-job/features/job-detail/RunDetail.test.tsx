// @vitest-environment jsdom

import type { Job, Run } from "@shared/contracts/generated/daemon";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

vi.mock("@renderer/domains/workspace", () => ({
  useProject: (projectId: string) =>
    projectId === "project-1" ? { workspaces: [{ id: "primary-1", kind: "primary", localPath: "/repo" }] } : undefined,
  projectPrimaryWorkspace: (project: { workspaces: { kind: string }[] }) =>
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

  it("shows the output and error of a run without a session, and closes", () => {
    const onClose = vi.fn();
    render(
      <RunDetail job={job} run={{ ...baseRun, status: "failed", errorMessage: "exit status 1" }} onClose={onClose} />,
    );

    expect(screen.getByText("printed output")).toBeTruthy();
    expect(screen.getByText("exit status 1")).toBeTruthy();
    expect(screen.queryByTestId("scheduled-run-chat")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "scheduledJob.runs.close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("says a run still going has no output yet", () => {
    render(<RunDetail job={job} run={{ ...baseRun, status: "running", responseBody: null }} onClose={vi.fn()} />);

    expect(screen.getByText("scheduledJob.runs.outputPending")).toBeTruthy();
  });
});
