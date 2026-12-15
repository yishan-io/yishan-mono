// @vitest-environment jsdom

import { workspaceStore } from "@renderer/domains/workspace";
import {
  resetSeededProjects,
  seedProjects,
  seedWorkspaces,
} from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Automation } from "@yishan-io/core/daemon/generated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../../../../domains/session/state/sessionStore";
import { makeAutomation } from "../../testing/automationFixtures.testUtils";
import { AutomationDialog } from "./AutomationDialog";

const mocked = vi.hoisted(() => ({
  createAutomation: vi.fn(),
  updateAutomation: vi.fn(),
  listCliStatuses: vi.fn(async () => [] as unknown[]),
  listAgentModels: vi.fn(),
  triggerTypes: vi.fn(async () => [] as unknown[]),
  listWebhooks: vi.fn(async () => [] as unknown[]),
  listRepos: vi.fn(async () => [] as unknown[]),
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
    "automation.create": mocked.createAutomation,
    "automation.update": mocked.updateAutomation,
    "cliTools.listStatuses": mocked.listCliStatuses,
    "agent.listModels": mocked.listAgentModels,
    "automation.triggerTypes": mocked.triggerTypes,
    "webhook.list": mocked.listWebhooks,
    "githubHook.list": mocked.listRepos,
    "webhook.recentTypes": () => ["build.failed"],
  });
});

const initialSessionState = sessionStore.getState();

const baseAutomation = makeAutomation({
  nodeId: "node-2",
  name: "Tuesday digest",
  trigger: {
    source: "schedule",
    type: "schedule.due",
    schedule: { cronExpression: "30 14 * * 2", timezone: "UTC", catchUp: "latest" },
  },
  action: {
    kind: "agent_run",
    agentRun: { agentKind: "opencode", prompt: "Prepare the digest", model: null, command: null, timeoutSeconds: 300 },
  },
});

function renderDialog(automation?: Automation) {
  const queryClient = new QueryClient();

  return render(
    <QueryClientProvider client={queryClient}>
      <AutomationDialog automation={automation} open onClose={() => {}} />
    </QueryClientProvider>,
  );
}

describe("AutomationDialog", () => {
  afterEach(() => {
    resetSeededProjects();
    sessionStore.setState(initialSessionState, true);
    cleanup();
    vi.clearAllMocks();
  });

  it("submits with the selected project default on this daemon's node", async () => {
    sessionStore.setState({ daemonId: "node-daemon" });
    workspaceStore.setState({
      activeProjectId: "project-2",
    });
    mocked.createAutomation.mockResolvedValue(makeAutomation({ id: "a-new" }));
    renderDialog();

    // Automations always run on this machine, so there is no node picker.
    expect(screen.queryByText("automation.form.node")).toBeNull();

    fireEvent.change(screen.getByPlaceholderText("automation.form.namePlaceholder"), {
      target: { value: "Morning summary" },
    });
    fireEvent.change(screen.getByPlaceholderText("automation.form.promptPlaceholder"), {
      target: { value: "Summarize project status" },
    });
    fireEvent.click(screen.getByRole("button", { name: "automation.form.submit" }));

    await waitFor(() => {
      expect(mocked.createAutomation).toHaveBeenCalledWith({
        name: "Morning summary",
        projectId: "project-2",
        nodeId: "node-daemon",
        trigger: {
          source: "schedule",
          schedule: { cronExpression: "0 9 * * 1-5", timezone: "UTC", catchUp: "none" },
        },
        action: {
          kind: "agent_run",
          agentRun: { agentKind: "ys", prompt: "Summarize project status", timeoutSeconds: 300 },
        },
      });
    });

    expect(screen.getByText(/^automation.form.nextRunEstimate:/)).toBeTruthy();
  });

  it("runs a new automation with Claude Code and one of its models when it is installed", async () => {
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
    mocked.createAutomation.mockResolvedValue(makeAutomation({ id: "a-new" }));
    renderDialog();

    fireEvent.mouseDown(await screen.findByRole("combobox", { name: "automation.form.agent" }));
    fireEvent.click(screen.getByRole("option", { name: "common.agents.claude" }));
    await waitFor(() => expect(mocked.listAgentModels).toHaveBeenCalledWith({ agentKind: "claude" }));
    fireEvent.click(await screen.findByRole("combobox", { name: "automation.form.model" }));
    fireEvent.click(await screen.findByRole("button", { name: "Opus" }));
    fireEvent.change(screen.getByPlaceholderText("automation.form.namePlaceholder"), {
      target: { value: "Nightly check" },
    });
    fireEvent.change(screen.getByPlaceholderText("automation.form.promptPlaceholder"), {
      target: { value: "Check the build" },
    });
    fireEvent.click(screen.getByRole("button", { name: "automation.form.submit" }));

    await waitFor(() => {
      expect(mocked.createAutomation).toHaveBeenCalledWith(
        expect.objectContaining({
          action: {
            kind: "agent_run",
            agentRun: expect.objectContaining({ agentKind: "claude", model: "opus", prompt: "Check the build" }),
          },
        }),
      );
    });
  });

  it("defaults a new automation to a visible project when the selected one is hidden", async () => {
    sessionStore.setState({ daemonId: "node-daemon" });
    seedProjects([
      { id: "project-hidden", name: "Hidden Project", hidden: true },
      { id: "project-visible", name: "Visible Project" },
    ]);
    workspaceStore.setState({ activeProjectId: "project-hidden" });
    mocked.createAutomation.mockResolvedValue(makeAutomation({ id: "a-new" }));
    renderDialog();

    const project = screen.getByRole("combobox", { name: "automation.form.project" }) as HTMLInputElement;
    expect(project.value).toBe("Visible Project");

    fireEvent.change(screen.getByPlaceholderText("automation.form.namePlaceholder"), { target: { value: "Digest" } });
    fireEvent.change(screen.getByPlaceholderText("automation.form.promptPlaceholder"), { target: { value: "Sum up" } });
    fireEvent.click(screen.getByRole("button", { name: "automation.form.submit" }));
    await waitFor(() =>
      expect(mocked.createAutomation).toHaveBeenCalledWith(expect.objectContaining({ projectId: "project-visible" })),
    );
  });

  it("still shows the hidden project of an automation being edited", () => {
    seedProjects([
      { id: "project-1", name: "Hidden Project", hidden: true },
      { id: "project-visible", name: "Visible Project" },
    ]);
    renderDialog(baseAutomation);

    const project = screen.getByRole("combobox", { name: "automation.form.project" }) as HTMLInputElement;
    expect(project.value).toBe("Hidden Project");
  });

  it("saves only the name of an automation whose trigger and action did not change", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    seedWorkspaces([]);

    mocked.updateAutomation.mockResolvedValue(baseAutomation);
    renderDialog(baseAutomation);
    expect(screen.queryByText("automation.form.node")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "automation.edit.save" }));

    await waitFor(() => {
      expect(mocked.updateAutomation).toHaveBeenCalledWith({
        automationId: "a-1",
        name: "Tuesday digest",
      });
    });

    expect(screen.getByText(/^automation.form.nextRunEstimate:/)).toBeTruthy();
    expect(consoleErrorSpy).not.toHaveBeenCalledWith(expect.stringContaining("out-of-range value"));
    consoleErrorSpy.mockRestore();
  });

  it("creates an automation a webhook starts, without offering to run an agent in the project", async () => {
    sessionStore.setState({ daemonId: "node-daemon" });
    workspaceStore.setState({ activeProjectId: "project-2" });
    mocked.createAutomation.mockResolvedValue(makeAutomation({ id: "a-new" }));
    mocked.listWebhooks.mockResolvedValue([{ id: "hook-1", label: "CI", url: "https://relay.test/h", createdAt: "" }]);
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "automation.trigger.webhook" }));
    fireEvent.change(screen.getByPlaceholderText("automation.form.namePlaceholder"), { target: { value: "Fix CI" } });
    fireEvent.change(screen.getByPlaceholderText("automation.form.promptPlaceholder"), { target: { value: "Look" } });

    // Delegating is all a webhook can start, so there is nothing to pick.
    const action = screen.getByRole("combobox", { name: "automation.form.action" });
    expect(action.textContent).toBe("automation.action.kind.delegate");
    expect(action.getAttribute("aria-disabled")).toBe("true");

    const webhooks = screen.getByLabelText("automation.form.webhooks");
    await waitFor(() => expect(webhooks.hasAttribute("disabled")).toBe(false));
    fireEvent.mouseDown(webhooks);
    fireEvent.click(await screen.findByRole("option", { name: "CI" }));
    fireEvent.blur(webhooks);

    // One type is picked from those received lately; the other is typed and left in the field.
    const eventTypes = screen.getByLabelText("automation.form.eventTypes");
    fireEvent.mouseDown(eventTypes);
    fireEvent.click(await screen.findByRole("option", { name: "build.failed" }));
    fireEvent.change(eventTypes, { target: { value: " deploy.failed " } });
    fireEvent.blur(eventTypes);
    fireEvent.click(screen.getByRole("button", { name: "automation.form.submit", hidden: true }));

    await waitFor(() => {
      expect(mocked.createAutomation).toHaveBeenCalledWith(
        expect.objectContaining({
          trigger: {
            source: "webhook",
            filters: { hookIds: ["hook-1"], eventTypes: ["build.failed", "deploy.failed"] },
          },
          action: expect.objectContaining({ kind: "delegate" }),
        }),
      );
    });
  });

  it("creates an automation a GitHub event starts, for a project on GitHub only", async () => {
    sessionStore.setState({ daemonId: "node-daemon" });
    workspaceStore.setState({ activeProjectId: "project-2" });
    mocked.createAutomation.mockResolvedValue(makeAutomation({ id: "a-new" }));
    mocked.listRepos.mockResolvedValue([{ repo: "octo/app", projectIds: ["project-2"], state: "off", error: "" }]);
    renderDialog();

    fireEvent.click(await screen.findByRole("button", { name: "automation.trigger.github" }));
    // Its webhook is off, so nothing would start it yet.
    expect(screen.getByText("automation.form.githubHookOff")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("automation.form.namePlaceholder"), { target: { value: "Fix CI" } });
    fireEvent.change(screen.getByPlaceholderText("automation.form.promptPlaceholder"), { target: { value: "Look" } });

    expect(screen.getByLabelText("automation.form.githubFilter.labels")).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "automation.form.githubEvent" }));
    fireEvent.click(screen.getByRole("option", { name: "automation.trigger.githubEvent.ciFailed" }));
    expect(screen.queryByLabelText("automation.form.githubFilter.labels")).toBeNull();
    const branches = screen.getByLabelText("automation.form.githubFilter.branches");
    fireEvent.change(branches, { target: { value: "main" } });
    fireEvent.blur(branches);
    fireEvent.click(screen.getByRole("button", { name: "automation.form.submit", hidden: true }));

    await waitFor(() => {
      expect(mocked.createAutomation).toHaveBeenCalledWith(
        expect.objectContaining({
          trigger: { source: "github", type: "github.ci.failed", filters: { branches: ["main"], senders: [] } },
          action: expect.objectContaining({ kind: "delegate" }),
        }),
      );
    });
  });

  it("offers no GitHub trigger for a project that is not on GitHub", async () => {
    workspaceStore.setState({ activeProjectId: "project-1" });
    mocked.listRepos.mockResolvedValue([{ repo: "octo/app", projectIds: ["project-2"], state: "active", error: "" }]);
    renderDialog();
    await waitFor(() => expect(mocked.listRepos).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "automation.trigger.webhook" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "automation.trigger.github" })).toBeNull();
  });
});
