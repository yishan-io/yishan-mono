// @vitest-environment jsdom

import { workspaceStore } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { Job } from "@shared/contracts/generated/daemon";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../../../../domains/session/state/sessionStore";
import { JobDialog } from "./JobDialog";

const mocked = vi.hoisted(() => ({
  createScheduledJob: vi.fn(),
  updateScheduledJob: vi.fn(),
  listCliStatuses: vi.fn(async () => [] as unknown[]),
  listAgentModels: vi.fn(),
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
    "cliTools.listStatuses": mocked.listCliStatuses,
    "agent.listModels": mocked.listAgentModels,
  });
});

const initialSessionState = sessionStore.getState();

const baseJob: Job = {
  id: "job-1",
  projectId: "project-1",
  nodeId: "node-2",
  name: "Tuesday digest",
  agentKind: "opencode",
  prompt: "Prepare the digest",
  model: null,
  command: null,
  cronExpression: "30 14 * * 2",
  timezone: "UTC",
  timeoutSeconds: 300,
  status: "active",
  nextRunAt: "2024-01-02T14:30:00.000Z",
  lastScheduledFor: null,
  lastRunAt: null,
  lastRunStatus: null,
  lastErrorCode: null,
  lastErrorMessage: null,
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
    sessionStore.setState({ daemonId: "node-daemon" });
    workspaceStore.setState({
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
        name: "Morning summary",
        projectId: "project-2",
        nodeId: "node-daemon",
        agentKind: "ys",
        cronExpression: "0 9 * * 1-5",
        prompt: "Summarize project status",
        timezone: "UTC",
        timeoutSeconds: 300,
      });
    });

    expect(screen.getByText(/^scheduledJob.form.nextRunEstimate:/)).toBeTruthy();
  });

  it("offers local folders and defaults to the selected one", async () => {
    sessionStore.setState({ daemonId: "node-daemon" });
    seedWorkspaces([{ id: "folder-1", kind: "folder", name: "notes", projectId: "" }]);
    workspaceStore.setState({ activeProjectId: LOCAL_FOLDER_PROJECT_ID, activeWorkspaceId: "folder-1" });
    mocked.createScheduledJob.mockResolvedValue({ id: "job-new" });
    renderDialog();

    expect((screen.getByRole("combobox", { name: "scheduledJob.form.project" }) as HTMLInputElement).value).toBe(
      "notes",
    );
    fireEvent.change(screen.getByPlaceholderText("scheduledJob.form.namePlaceholder"), {
      target: { value: "Tidy notes" },
    });
    fireEvent.change(screen.getByPlaceholderText("scheduledJob.form.promptPlaceholder"), {
      target: { value: "Tidy the notes" },
    });
    fireEvent.click(screen.getByRole("button", { name: "scheduledJob.form.submit" }));

    await waitFor(() => {
      expect(mocked.createScheduledJob).toHaveBeenCalledWith(expect.objectContaining({ projectId: "folder-1" }));
    });
    seedWorkspaces([]);
  });

  it("runs a new job with Claude Code and one of its models when it is installed", async () => {
    sessionStore.setState({ daemonId: "node-daemon" });
    workspaceStore.setState({ activeProjectId: "project-2" });
    mocked.listCliStatuses.mockResolvedValue([
      { toolId: "claude", category: "agent", label: "Claude Code", installed: true, statusDetail: "" },
    ]);
    mocked.listAgentModels.mockResolvedValue({
      agentKind: "claude",
      models: [{ id: "opus", name: "Opus", reasoning: false }],
      source: "static",
      fetchedAt: 0,
      cacheExpiry: 0,
    });
    mocked.createScheduledJob.mockResolvedValue({ id: "job-new" });
    renderDialog();

    fireEvent.mouseDown(await screen.findByRole("combobox", { name: "scheduledJob.form.agent" }));
    fireEvent.click(screen.getByRole("option", { name: "common.agents.claude" }));
    await waitFor(() => expect(mocked.listAgentModels).toHaveBeenCalledWith({ agentKind: "claude" }));
    fireEvent.click(await screen.findByRole("combobox", { name: "scheduledJob.form.model" }));
    fireEvent.click(await screen.findByRole("button", { name: "Opus" }));
    fireEvent.change(screen.getByPlaceholderText("scheduledJob.form.namePlaceholder"), {
      target: { value: "Nightly check" },
    });
    fireEvent.change(screen.getByPlaceholderText("scheduledJob.form.promptPlaceholder"), {
      target: { value: "Check the build" },
    });
    fireEvent.click(screen.getByRole("button", { name: "scheduledJob.form.submit" }));

    await waitFor(() => {
      expect(mocked.createScheduledJob).toHaveBeenCalledWith(
        expect.objectContaining({ agentKind: "claude", model: "opus", prompt: "Check the build" }),
      );
    });
  });

  it("submits the existing editable defaults for the current job", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    seedWorkspaces([]);

    mocked.updateScheduledJob.mockResolvedValue(baseJob);
    renderDialog(baseJob);
    expect(screen.queryByText("scheduledJob.form.node")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "scheduledJob.edit.save" }));

    await waitFor(() => {
      expect(mocked.updateScheduledJob).toHaveBeenCalledWith({
        jobId: "job-1",
        name: "Tuesday digest",
        agentKind: "opencode",
        cronExpression: "30 14 * * 2",
        timezone: "UTC",
        prompt: "Prepare the digest",
        model: null,
        timeoutSeconds: 300,
      });
    });

    expect(screen.getByText(/^scheduledJob.form.nextRunEstimate:/)).toBeTruthy();
    expect(consoleErrorSpy).not.toHaveBeenCalledWith(expect.stringContaining("out-of-range value"));
    consoleErrorSpy.mockRestore();
  });
});
