// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeAutomation, makeRun } from "../../testing/automationFixtures.testUtils";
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
  useWorkspace: (workspaceId: string | null) =>
    workspaceId === "delegated-1"
      ? { id: "delegated-1", name: "fix-login", projectId: "project-1", localPath: "/repo-wt" }
      : undefined,
  useProject: (projectId: string) =>
    projectId === "project-1"
      ? { workspaces: [{ id: "primary-1", kind: "primary", localPath: "/repo", projectId: "project-1" }] }
      : undefined,
  projectPrimaryWorkspace: (project: { workspaces: Array<{ kind: string }> }) =>
    project.workspaces.find((workspace) => workspace.kind === "primary"),
}));

vi.mock("@renderer/ui/automation/RunStatusIcon", () => ({
  RunStatusIcon: () => null,
}));

const automation = makeAutomation({ name: "Nightly" });

const withAgent = (agentKind: string) =>
  makeAutomation({
    name: "Nightly",
    action: {
      kind: "agent_run",
      agentRun: { prompt: "Send digest", model: null, command: null, timeoutSeconds: 300, agentKind },
    },
  });

const baseRun = makeRun({
  responseBody: "printed output",
  agentKind: null,
  finishedAt: "2026-07-22T00:00:02.000Z",
});

afterEach(() => {
  cleanup();
});

describe("RunDetail", () => {
  it("shows the conversation of a run that kept a session, in the project's primary workspace", () => {
    render(<RunDetail automation={automation} run={{ ...baseRun, sessionId: "session-1" }} onClose={vi.fn()} />);

    const chat = screen.getByTestId("scheduled-run-chat");
    expect(JSON.parse(chat.getAttribute("data-props") ?? "{}")).toMatchObject({
      sessionId: "session-1",
      workspaceId: "primary-1",
      cwd: "/repo",
    });
    expect(screen.queryByText("printed output")).toBeNull();
  });

  it("shows a Claude Code run's output and continues its session in a terminal of the primary workspace", () => {
    const claudeAutomation = withAgent("claude");
    render(
      <RunDetail automation={claudeAutomation} run={{ ...baseRun, sessionId: "claude-session" }} onClose={vi.fn()} />,
    );

    expect(screen.getByText("printed output")).toBeTruthy();
    expect(screen.queryByTestId("scheduled-run-chat")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "automation.runs.resumeInTerminal" }));
    expect(mocks.openTerminal).toHaveBeenCalledWith({
      workspaceId: "primary-1",
      title: "Nightly",
      launchCommand: "claude --resume claude-session",
      agentKind: "claude",
    });
    expect(mocks.activateWorkspace).toHaveBeenCalledWith({ workspaceId: "primary-1", projectId: "project-1" });
  });

  it("opens a run by the agent it ran, not the one its automation runs now", () => {
    const ysAutomation = withAgent("ys");
    render(
      <RunDetail
        automation={ysAutomation}
        run={{ ...baseRun, sessionId: "claude-session", agentKind: "claude" }}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("scheduled-run-chat")).toBeNull();
    expect(screen.getByRole("button", { name: "automation.runs.resumeInTerminal" })).toBeTruthy();
  });

  it("shows the output and error of a run without a session, and closes", () => {
    const onClose = vi.fn();
    render(
      <RunDetail
        automation={automation}
        run={{ ...baseRun, status: "failed", errorMessage: "exit status 1" }}
        onClose={onClose}
      />,
    );

    expect(screen.getByText("printed output")).toBeTruthy();
    expect(screen.getByText("exit status 1")).toBeTruthy();
    expect(screen.queryByTestId("scheduled-run-chat")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "common.actions.close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("says a run still going has no output yet", () => {
    render(
      <RunDetail
        automation={automation}
        run={{ ...baseRun, status: "running", responseBody: null }}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText("automation.runs.outputPending")).toBeTruthy();
  });

  it("shows what started the run and the prompt the agent got", () => {
    const run = makeRun({
      event: { ...baseRun.event, source: "test", replayOf: "e-0" },
      prompt: "look at it",
    });
    render(<RunDetail automation={automation} run={run} onClose={vi.fn()} />);

    expect(screen.getByText("automation.event.startedBy")).toBeTruthy();
    expect(screen.getByText("automation.event.replayOf")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "automation.event.showPrompt" }));
    expect(screen.getByText("look at it")).toBeTruthy();
  });

  it("says a skipped run did not run", () => {
    render(
      <RunDetail
        automation={automation}
        run={{ ...baseRun, status: "skipped", skipReason: "inactive", responseBody: null }}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText("automation.runs.notRun")).toBeTruthy();
    expect(screen.getByText("automation.runs.skipReason.inactive")).toBeTruthy();
  });

  it("lists the event's facts without its ids", () => {
    const run = makeRun({
      event: {
        ...baseRun.event,
        source: "github",
        type: "github.pr",
        payload: { prId: "p-1", title: "Fix login", state: "merged" },
      },
    });
    render(<RunDetail automation={automation} run={run} onClose={vi.fn()} />);

    const facts = screen.getByTestId("run-event-payload");
    expect(facts.textContent).toContain("Fix login");
    expect(facts.textContent).not.toContain("p-1");
  });

  it("opens the workspace a delegated run created, and shows its session there", () => {
    const onClose = vi.fn();
    render(
      <RunDetail
        automation={automation}
        run={{ ...baseRun, workspaceId: "delegated-1", sessionId: "session-2" }}
        onClose={onClose}
      />,
    );

    const chat = screen.getByTestId("scheduled-run-chat");
    expect(JSON.parse(chat.getAttribute("data-props") ?? "{}")).toMatchObject({
      workspaceId: "delegated-1",
      cwd: "/repo-wt",
    });
    fireEvent.click(screen.getByRole("button", { name: "automation.runs.openWorkspace" }));
    expect(mocks.activateWorkspace).toHaveBeenCalledWith({ workspaceId: "delegated-1", projectId: "project-1" });
    expect(onClose).toHaveBeenCalled();
  });
});
