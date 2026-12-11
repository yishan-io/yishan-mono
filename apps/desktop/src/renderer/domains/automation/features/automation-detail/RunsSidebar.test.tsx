// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../../../session/state/sessionStore";
import { makeAutomation, makeRun } from "../../testing/automationFixtures.testUtils";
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
  return mockDaemonCalls({ "automation.listRuns": mocked.listRuns });
});

vi.mock("@renderer/ui/automation/RunStatusIcon", () => ({
  RunStatusIcon: ({ status, size }: { status: string; size: number }) => (
    <span data-testid="automation-run-status-icon" data-size={size} data-status={status} />
  ),
}));

const automation = makeAutomation();
const run = makeRun({ status: "failed", responseBody: null, agentKind: null });

afterEach(() => {
  sessionStore.setState(initialSessionState, true);
  cleanup();
  vi.clearAllMocks();
});

describe("RunsSidebar", () => {
  it("shows the translated run label beside a 13px icon without a status tooltip", async () => {
    mocked.listRuns.mockResolvedValueOnce([run]);

    renderWithQueryClient(<RunsSidebar automation={automation} selectedRunId={null} onSelectRun={vi.fn()} />);

    expect(await screen.findByText("automation.runs.status.failed")).toBeTruthy();
    const icon = screen.getByTestId("automation-run-status-icon");
    expect(icon.getAttribute("data-size")).toBe("13");
    expect(icon.closest("[data-testid='tooltip']")).toBeNull();
    expect(mocked.listRuns).toHaveBeenCalledWith({ automationId: "a-1", limit: 20 });
  });

  it("selects a run when its entry is clicked and marks the selected one", async () => {
    mocked.listRuns.mockResolvedValueOnce([run]);
    const onSelectRun = vi.fn();

    renderWithQueryClient(<RunsSidebar automation={automation} selectedRunId="run-1" onSelectRun={onSelectRun} />);

    const entry = (await screen.findByText("automation.runs.status.failed")).closest("button");
    expect(entry?.getAttribute("aria-pressed")).toBe("true");
    if (entry) fireEvent.click(entry);
    expect(onSelectRun).toHaveBeenCalledWith("run-1");
  });

  it("lists a skipped run with its reason and the source of its event", async () => {
    mocked.listRuns.mockResolvedValueOnce([
      makeRun({ id: "run-2", status: "skipped", skipReason: "still_running", startedAt: null }),
    ]);

    renderWithQueryClient(<RunsSidebar automation={automation} selectedRunId={null} onSelectRun={vi.fn()} />);

    expect(await screen.findByText("automation.runs.status.skipped")).toBeTruthy();
    expect(screen.getByText("automation.runs.skipReason.still_running")).toBeTruthy();
    expect(screen.getByText("automation.event.source.schedule")).toBeTruthy();
  });
});
