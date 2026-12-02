// @vitest-environment jsdom

import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import type { Job } from "@shared/contracts/generated/daemon";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../../../../domains/session/state/sessionStore";
import { JobDialog } from "./JobDialog";

const mocked = vi.hoisted(() => ({
  createScheduledJob: vi.fn(),
  updateScheduledJob: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string, options?: { value?: string }) => (options?.value ? `${key}:${options.value}` : key),
  }),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "scheduledJob.create": mocked.createScheduledJob,
    "scheduledJob.update": mocked.updateScheduledJob,
  });
});

const initialSessionState = sessionStore.getState();

const baseJob: Job = {
  id: "job-1",
  organizationId: "org-1",
  projectId: "project-1",
  nodeId: "node-2",
  name: "Tuesday digest",
  agentKind: "opencode",
  prompt: "Prepare the digest",
  model: null,
  command: null,
  cronExpression: "30 14 * * 2",
  timezone: "UTC",
  status: "active",
  nextRunAt: "2024-01-02T14:30:00.000Z",
  lastScheduledFor: null,
  lastRunAt: null,
  lastRunStatus: null,
  lastErrorCode: null,
  lastErrorMessage: null,
  createdByUserId: "user-1",
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
};

function renderDialog(job?: Job) {
  const queryClient = new QueryClient();

  return render(
    <QueryClientProvider client={queryClient}>
      <JobDialog job={job} open onClose={() => {}} />
    </QueryClientProvider>,
  );
}

describe("JobDialog", () => {
  afterEach(() => {
    sessionStore.setState(initialSessionState, true);
    cleanup();
    vi.clearAllMocks();
  });

  it("submits with the selected project default on this daemon's node", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1", daemonId: "node-daemon" });
    workspaceSelectionStore.setState({
      activeProjectId: "project-2",
    });
    mocked.createScheduledJob.mockResolvedValue({ id: "job-new" });
    renderDialog();

    // Jobs always run on this machine, so there is no node picker.
    expect(screen.queryByText("scheduledJob.form.node")).toBeNull();

    fireEvent.change(screen.getByPlaceholderText("scheduledJob.form.namePlaceholder"), {
      target: { value: "Morning summary" },
    });
    fireEvent.change(screen.getByPlaceholderText("scheduledJob.form.promptPlaceholder"), {
      target: { value: "Summarize project status" },
    });
    fireEvent.click(screen.getByRole("button", { name: "scheduledJob.form.submit" }));

    await waitFor(() => {
      expect(mocked.createScheduledJob).toHaveBeenCalledWith({
        organizationId: "org-1",
        name: "Morning summary",
        projectId: "project-2",
        nodeId: "node-daemon",
        agentKind: "pi",
        cronExpression: "0 9 * * 1-5",
        prompt: "Summarize project status",
        timezone: "UTC",
      });
    });

    expect(screen.getByText(/^scheduledJob.form.nextRunEstimate:/)).toBeTruthy();
  });

  it("submits the existing editable defaults for the current job", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    sessionStore.setState({ selectedOrganizationId: "org-1" });
    seedWorkspaces([]);

    mocked.updateScheduledJob.mockResolvedValue(baseJob);
    renderDialog(baseJob);
    expect(screen.queryByText("scheduledJob.form.node")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "scheduledJob.edit.save" }));

    await waitFor(() => {
      expect(mocked.updateScheduledJob).toHaveBeenCalledWith({
        organizationId: "org-1",
        jobId: "job-1",
        name: "Tuesday digest",
        agentKind: "pi",
        cronExpression: "30 14 * * 2",
        timezone: "UTC",
        prompt: "Prepare the digest",
      });
    });

    expect(screen.getByText(/^scheduledJob.form.nextRunEstimate:/)).toBeTruthy();
    expect(consoleErrorSpy).not.toHaveBeenCalledWith(expect.stringContaining("out-of-range value"));
    consoleErrorSpy.mockRestore();
  });
});
