// @vitest-environment jsdom

import { TabsProvider, inertTabsApi } from "@renderer/app/contracts/tabs";
import { requestTabFocus, tabFocusApi } from "@renderer/app/runtime/tabFocusIntent";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentMessage, AgentModel } from "../../../chat/agentChatTypes";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { AgentChatView as RealAgentChatView } from "./AgentChatView";

const initialAgentSessionState = agentSessionStore.getState();

const mocked = vi.hoisted(() => {
  const stateRef: {
    current: {
      richComposerRenderCount: number;
      shouldExposeComposerAsTextbox: boolean;
      agentModelSelectorRenderCount: number;
      latestAgentModelSelectorProps: {
        onModelChange: ((model: AgentModel) => void | Promise<void>) | null;
        onAddProvider: (() => void) | null;
        onThinkingLevelSelect: ((level: string) => void) | null;
      };
      latestProviderCredentialDialogProps: {
        open: boolean;
        mode: "add" | "edit";
        onClose: () => void;
        onSaved: (providerId?: string) => void;
      } | null;
      latestRichComposerProps: {
        value?: string;
        onChange?: (value: string) => void;
        onSubmit?: (value: string) => void;
      } | null;
    };
  } = {
    current: {
      richComposerRenderCount: 0,
      shouldExposeComposerAsTextbox: false,
      latestRichComposerProps: null,
      agentModelSelectorRenderCount: 0,
      latestAgentModelSelectorProps: {
        onModelChange: null,
        onAddProvider: null,
        onThinkingLevelSelect: null,
      },
      latestProviderCredentialDialogProps: null,
    },
  };

  return {
    stateRef,
    abortAgent: vi.fn(),
    ensurePiSession: vi.fn().mockResolvedValue("session-1"),
    openInOppositePane: vi.fn(),
    cancelSubagentRun: vi.fn(),
    clearPiSessionHandle: vi.fn(),
    reattachPiSession: vi.fn(),
    respondToAgentExtensionUiRequest: vi.fn(),
    fetchAgentState: vi.fn().mockResolvedValue(undefined),
    fetchAgentMessages: vi.fn().mockResolvedValue(undefined),
    fetchAgentModels: vi.fn().mockResolvedValue(undefined),
    refreshAgentSessionStats: vi.fn().mockResolvedValue(undefined),
    setAgentChatStreamTabVisible: vi.fn(),
    setAgentModel: vi.fn(),
    setAgentThinkingLevel: vi.fn(),
    stopPiSession: vi.fn().mockResolvedValue(undefined),
    sendAgentPrompt: vi.fn(),
    startAgentChatSession: vi.fn(async (sessionId: string) => {
      const chat = agentSessionStore.getState().sessions[sessionId];
      if (!chat) return;
      // Replicate the read-only subagent fast path: the transcript is streamed from the
      // parent session, so no Pi session is started.
      if (chat.view === "subagent" && chat.parentSessionId) {
        const parentSession = agentChatStore.getState().sessionsByTabId[chat.parentSessionId];
        const initialMessages = parentSession?.subagentLiveTranscripts[sessionId] ?? [];
        const isChildFinished = parentSession?.finishedSubagents.some(
          (subagent) => subagent.childSessionId === sessionId,
        );
        const isParentTrackingChild =
          !isChildFinished &&
          Boolean(
            parentSession?.subagentLiveTranscripts[sessionId] ||
              parentSession?.subagentProgressTargets.some((target) => target.childSessionId === sessionId),
          );
        if (isParentTrackingChild) {
          agentChatStore.getState().initSession(sessionId, sessionId);
          agentChatStore.getState().replaceMessages(sessionId, initialMessages);
          agentChatStore.getState().setAvailableModels(sessionId, []);
          agentChatStore.getState().markStateLoaded(sessionId);
          return;
        }
      }
      await mocked.ensurePiSession({
        sessionId,
        workspaceId: chat.workspaceId,
        cwd: chat.cwd,
        view: chat.view,
        fresh: chat.fresh,
      });
      await mocked.fetchAgentState({ tabId: sessionId, sessionId });
      await mocked.fetchAgentMessages({ tabId: sessionId, sessionId });
      await mocked.fetchAgentModels({ tabId: sessionId, sessionId });
      await mocked.refreshAgentSessionStats(sessionId);
    }),
    recoverAgentSessionAfterReconnect: vi.fn(
      async (opts: { workspaceId: string; cwd: string; sessionId: string; view: string }) => {
        await mocked.reattachPiSession(opts.sessionId);
        await mocked.fetchAgentState({ tabId: opts.sessionId, sessionId: opts.sessionId });
        await mocked.fetchAgentMessages({ tabId: opts.sessionId, sessionId: opts.sessionId });
        await mocked.fetchAgentModels({ tabId: opts.sessionId, sessionId: opts.sessionId });
        await mocked.refreshAgentSessionStats(opts.sessionId);
      },
    ),
    restartAgentSessionForProvider: vi.fn(
      async (opts: {
        tabId: string;
        workspaceId: string;
        cwd: string;
        sessionId: string;
        providerId: string;
      }) => {
        await mocked.fetchAgentModels({ tabId: opts.tabId, sessionId: opts.sessionId });
        const models = agentChatStore.getState().sessionsByTabId[opts.tabId]?.availableModels ?? [];
        const providerVisible = models.some(
          (model) => model.provider?.trim().toLowerCase() === opts.providerId.trim().toLowerCase(),
        );
        if (providerVisible) {
          return;
        }
        await mocked.stopPiSession(opts.tabId);
        try {
          await mocked.ensurePiSession({ sessionId: opts.sessionId, workspaceId: opts.workspaceId, cwd: opts.cwd });
          const sessionId = opts.sessionId;
          await mocked.fetchAgentState({ tabId: opts.tabId, sessionId });
          await mocked.fetchAgentMessages({ tabId: opts.tabId, sessionId });
          await mocked.fetchAgentModels({ tabId: opts.tabId, sessionId });
          await mocked.refreshAgentSessionStats(sessionId);
        } catch (error) {
          agentChatStore.getState().setSessionError(opts.tabId, error instanceof Error ? error.message : String(error));
        }
      },
    ),
    getDaemonClient: vi.fn().mockResolvedValue({
      events: {
        frontendStream: {
          subscribe: vi.fn(() => ({ unsubscribe: vi.fn() })),
        },
      },
    }),
    agentMessageList: vi.fn(({ workingLabel }: { workingLabel?: string }) => (
      <div data-testid="agent-message-list">{workingLabel ? "working" : "idle"}</div>
    )),
    delay: vi.fn(async () => {}),
  };
});

vi.mock("../../../commands/agentChatCommands", () => ({
  abortAgent: mocked.abortAgent,
  clearPiSessionHandle: mocked.clearPiSessionHandle,
  ensurePiSession: mocked.ensurePiSession,
  handleAgentPiEvent: vi.fn(),
  reattachPiSession: mocked.reattachPiSession,
  refreshAgentSessionStats: mocked.refreshAgentSessionStats,
  respondToAgentExtensionUiRequest: mocked.respondToAgentExtensionUiRequest,
  sendAgentPrompt: mocked.sendAgentPrompt,
  stopPiSession: mocked.stopPiSession,
  startAgentChatSession: mocked.startAgentChatSession,
  restartAgentSessionForProvider: mocked.restartAgentSessionForProvider,
}));

vi.mock("../../../runtime/agentSessionRuntime", () => ({
  fetchAgentMessages: mocked.fetchAgentMessages,
  fetchAgentModels: mocked.fetchAgentModels,
  recoverAgentSessionAfterReconnect: mocked.recoverAgentSessionAfterReconnect,
}));

vi.mock("../../../subscriptions/agentChatPiEventShared", () => ({
  setAgentChatStreamTabVisible: mocked.setAgentChatStreamTabVisible,
  setAgentModel: mocked.setAgentModel,
  setAgentThinkingLevel: mocked.setAgentThinkingLevel,
}));

vi.mock("../../../commands/agentChatSubagentCommands", () => ({
  cancelSubagentRun: mocked.cancelSubagentRun,
}));

vi.mock("./composer/RichComposer", async () => {
  const React = await import("react");
  return {
    RichComposer: React.forwardRef<
      { focus: () => void },
      {
        value?: string;
        onChange?: (value: string) => void;
        onSubmit?: (value: string) => void;
      }
    >(function RichComposer(props, ref) {
      const composerRef = React.useRef<HTMLDivElement | null>(null);
      React.useImperativeHandle(ref, () => ({
        focus: () => composerRef.current?.focus(),
      }));
      mocked.stateRef.current.richComposerRenderCount += 1;
      mocked.stateRef.current.latestRichComposerProps = props;
      return (
        <div
          ref={composerRef}
          data-testid="rich-composer"
          role={mocked.stateRef.current.shouldExposeComposerAsTextbox ? "textbox" : undefined}
          tabIndex={mocked.stateRef.current.shouldExposeComposerAsTextbox ? 0 : undefined}
        />
      );
    }),
  };
});

vi.mock("@renderer/domains/agent/features/agent-chat/transcript/AgentMessageList", () => ({
  AgentMessageList: mocked.agentMessageList,
}));

vi.mock("@renderer/domains/agent/features/select-model/AgentModelSelector", () => ({
  AgentModelSelector: ({
    onModelChange,
    onAddProvider,
    onThinkingLevelSelect,
  }: {
    onModelChange: (model: AgentModel) => void | Promise<void>;
    onAddProvider?: () => void;
    onThinkingLevelSelect?: (level: string) => void;
  }) => {
    mocked.stateRef.current.agentModelSelectorRenderCount += 1;
    mocked.stateRef.current.latestAgentModelSelectorProps.onModelChange = onModelChange;
    mocked.stateRef.current.latestAgentModelSelectorProps.onAddProvider = onAddProvider ?? null;
    mocked.stateRef.current.latestAgentModelSelectorProps.onThinkingLevelSelect = onThinkingLevelSelect ?? null;
    return (
      <div data-testid="agent-model-selector">
        <button type="button" data-testid="add-provider-button" onClick={() => onAddProvider?.()}>
          Add Provider
        </button>
      </div>
    );
  },
}));

vi.mock("../../provider-credentials/ProviderCredentialDialog", () => ({
  ProviderCredentialDialog: (props: {
    open: boolean;
    mode: "add" | "edit";
    onClose: () => void;
    onSaved: (providerId?: string) => void;
  }) => {
    mocked.stateRef.current.latestProviderCredentialDialogProps = props;
    return props.open ? <div role="dialog" data-testid="provider-credential-dialog" /> : null;
  },
}));

// Keep the provider-visibility poll (useAgentChatProviderAdd) fast in tests.
vi.mock("@shared/async/delay", () => ({
  delay: mocked.delay,
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string, params: Record<string, unknown> = {}) => {
      const translations: Record<string, string> = {
        "agentChat.session.starting": "Starting agent session…",
        "agentChat.session.startFailed": "Failed to start agent session.",
        "agentChat.session.model": "Model: {{value}}",
        "agentChat.session.thinking": "Thinking: {{value}}",
        "agentChat.thinkingLevel.levels.low": "Low",
        "agentChat.subagent.title": "Sub-agents",
        "agentChat.subagent.interrupted": "Interrupted",
        "agentChat.subagent.cancelNamed": "Cancel sub-agent {{name}}",
        "agentChat.subagent.states.preparing": "Preparing",
        "agentChat.voice.start": "Click to record voice input",
        "agentChat.composer.submit": "Submit",
      };
      return (translations[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_match, name) => String(params[name]));
    },
  }),
}));

vi.mock("./skillPromptTransform", () => ({
  transformAgentChatPromptForSkills: vi.fn(async (prompt: string) => prompt),
}));

vi.mock("./useSlashCommands", () => ({
  useSlashCommands: () => [],
}));

function seedSession(input?: {
  state?: "starting" | "running" | "idle" | "error";
  messages?: AgentMessage[];
  streamingMessage?: AgentMessage | null;
  availableModels?: AgentModel[];
  currentModel?: AgentModel | null;
  thinkingLevel?: string | null;
  error?: string | null;
  turnError?: string | null;
  pendingUiRequest?: {
    id: string;
    method: "select" | "confirm" | "input" | "editor";
    title: string;
    options?: Array<{ index?: number; value: string; label: string; description?: string }>;
    placeholder?: string;
    prefill?: string;
    allowFreeform?: boolean;
    selectionMode?: "single" | "multiple";
  } | null;
}): void {
  const store = agentChatStore.getState();
  store.removeSession("tab-1");
  store.initSession("tab-1", "session-1");

  const model = input?.currentModel ??
    input?.availableModels?.[0] ?? {
      id: "anthropic/claude-sonnet-4",
      name: "Claude Sonnet 4",
    };

  store.setSessionState("tab-1", input?.state ?? "idle");
  store.setAvailableModels("tab-1", input?.availableModels ?? [model]);
  store.setCurrentModel("tab-1", model);
  if (input?.thinkingLevel === undefined) {
    store.setThinkingLevel("tab-1", "medium");
  } else if (input?.thinkingLevel !== null) {
    store.setThinkingLevel("tab-1", input.thinkingLevel);
  }

  for (const message of input?.messages ?? []) {
    store.appendMessage("tab-1", message);
  }

  if (input?.streamingMessage) {
    store.updateStreamingMessage("tab-1", input.streamingMessage);
  }

  if (input?.error) {
    store.setSessionError("tab-1", input.error);
  }

  if (input?.turnError) {
    store.setTurnError("tab-1", input.turnError);
  }

  if (input?.pendingUiRequest) {
    store.setPendingUiRequest("tab-1", input.pendingUiRequest);
  }
}

function createSubagentLifecycleMessage(input: {
  id: string;
  event: "started" | "completed";
  agentId: string;
  agentName: string;
  title: string;
  summary: string;
  childSessionId: string;
}): AgentMessage {
  return {
    id: input.id,
    role: "custom",
    customType: "pi-subagent-child",
    display: false,
    content: "",
    details: {
      event: input.event,
      agentId: input.agentId,
      agentName: input.agentName,
      title: input.title,
      summary: input.summary,
      childSessionId: input.childSessionId,
    },
  };
}

function createChildSessionMetadataMessage(input: {
  id: string;
  agentId: string;
  agentName: string;
  childSessionId: string;
  parentSessionId?: string;
}): AgentMessage {
  return {
    id: input.id,
    role: "custom",
    customType: "pi-subagent-parent",
    display: false,
    content: "",
    details: {
      version: 1,
      sessionKind: "subagent",
      agentId: input.agentId,
      agentName: input.agentName,
      childSessionId: input.childSessionId,
      parentSessionId: input.parentSessionId,
    },
  };
}

afterEach(() => {
  cleanup();
  agentChatStore.getState().removeSession("tab-1");
  agentSessionStore.setState(initialAgentSessionState, true);
  mocked.stateRef.current.richComposerRenderCount = 0;
  mocked.stateRef.current.shouldExposeComposerAsTextbox = false;
  mocked.stateRef.current.latestRichComposerProps = null;
  mocked.stateRef.current.agentModelSelectorRenderCount = 0;
  mocked.stateRef.current.latestAgentModelSelectorProps.onModelChange = null;
  // The send-failure test leaves a rejecting sendAgentPrompt implementation
  // behind; reset it so later tests can submit normally.
  mocked.sendAgentPrompt.mockReset();
  vi.useRealTimers();
  vi.clearAllMocks();
});

type LegacyChatViewProps = {
  tabId: string;
  workspaceId: string;
  cwd: string;
  /** A session that was opened before (history): it resumes instead of starting fresh. */
  sessionId?: string;
  sessionView?: "full" | "subagent-detail";
  subagentParentSessionId?: string;
  isActive?: boolean;
};

/** Seeds the chat in the agent session store (as opening it does), then renders its view. */
function AgentChatView(props: LegacyChatViewProps): ReactElement {
  if (!agentSessionStore.getState().sessions[props.tabId]) {
    const isSubagent = props.sessionView === "subagent-detail";
    agentSessionStore.getState().add({
      id: props.tabId,
      workspaceId: props.workspaceId,
      cwd: props.cwd,
      title: "Agent Chat",
      view: isSubagent ? "subagent" : "full",
      parentSessionId: isSubagent ? props.subagentParentSessionId : undefined,
      status: "live",
      fresh: props.sessionId ? undefined : true,
    });
  }

  return (
    <TabsProvider value={{ ...inertTabsApi, focus: tabFocusApi, openInOppositePane: mocked.openInOppositePane }}>
      <RealAgentChatView sessionId={props.tabId} isActive={props.isActive} />
    </TabsProvider>
  );
}

describe("AgentChatView", () => {
  it("shows a spinner immediately when opening a history session before local session state exists", () => {
    render(
      <AgentChatView
        tabId="tab-history-loading"
        workspaceId="workspace-1"
        cwd="/tmp/project"
        sessionId="history-session-1"
        isActive
      />,
    );

    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(screen.queryByText("Starting agent session…")).toBeNull();
  });

  it("keeps the history-session spinner visible until history responses arrive", async () => {
    render(
      <AgentChatView
        tabId="tab-history-pending"
        workspaceId="workspace-1"
        cwd="/tmp/project"
        sessionId="history-session-2"
        isActive
      />,
    );

    await waitFor(() => {
      expect(mocked.ensurePiSession).toHaveBeenCalled();
    });

    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(screen.queryByText("Starting agent session…")).toBeNull();
    expect(screen.queryByTestId("agent-message-list")).toBeNull();
  });

  it("starts a new chat as fresh and a history chat as a resume", async () => {
    render(<AgentChatView tabId="tab-new" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    await waitFor(() => {
      expect(mocked.ensurePiSession).toHaveBeenCalledWith({
        sessionId: "tab-new",
        workspaceId: "workspace-1",
        cwd: "/tmp/project",
        view: "full",
        fresh: true,
      });
    });

    render(
      <AgentChatView
        tabId="tab-history"
        workspaceId="workspace-1"
        cwd="/tmp/project"
        sessionId="tab-history"
        isActive
      />,
    );

    await waitFor(() => {
      expect(mocked.ensurePiSession).toHaveBeenCalledWith({
        sessionId: "tab-history",
        workspaceId: "workspace-1",
        cwd: "/tmp/project",
        view: "full",
        fresh: undefined,
      });
    });
  });

  it("shows the ended notice instead of the composer once the process ended, keeping the transcript", () => {
    seedSession({ state: "idle", messages: [{ id: "assistant-1", role: "assistant", content: "done" }] });
    agentSessionStore.getState().add({
      id: "tab-1",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      title: "Agent Chat",
      view: "full",
      status: "ended",
      fresh: true,
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(screen.getByText("agentChat.ended.message")).toBeTruthy();
    expect(screen.getByTestId("agent-message-list")).toBeTruthy();
    expect(screen.queryByTestId("rich-composer")).toBeNull();
  });

  it("marks the chat viewed only while its view is active", () => {
    seedSession();
    const view = render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive={false} />);
    expect(agentSessionStore.getState().viewedSessionIds).toEqual({});

    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    view.rerender(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(agentSessionStore.getState().viewedSessionIds).toEqual({ "tab-1": true });
    vi.restoreAllMocks();
  });

  it("does not reinitialize when unrelated agent-tab metadata changes", async () => {
    const { rerender } = render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    await waitFor(() => {
      expect(mocked.ensurePiSession).toHaveBeenCalledTimes(1);
    });

    rerender(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive={false} />);

    expect(mocked.ensurePiSession).toHaveBeenCalledTimes(1);
  });

  it("does not focus the composer through the shortcut while the session is starting", () => {
    seedSession({ state: "starting" });
    mocked.stateRef.current.shouldExposeComposerAsTextbox = true;
    const focusTarget = document.createElement("button");
    document.body.append(focusTarget);
    focusTarget.focus();

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);
    fireEvent(
      window,
      new CustomEvent("agent-chat-composer-focus", {
        detail: { tabId: "tab-1" },
      }),
    );

    expect(document.activeElement).toBe(focusTarget);
    focusTarget.remove();
  });

  it("focuses a deferred composer request after the session finishes starting", () => {
    seedSession({ state: "starting" });
    mocked.stateRef.current.shouldExposeComposerAsTextbox = true;
    const focusTarget = document.createElement("button");
    document.body.append(focusTarget);
    focusTarget.focus();

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);
    requestTabFocus("tab-1", "agent-composer", "manual");

    expect(document.activeElement).toBe(focusTarget);

    act(() => {
      agentChatStore.getState().setSessionState("tab-1", "idle");
    });

    expect(document.activeElement).toBe(screen.getByRole("textbox"));
    focusTarget.remove();
  });

  it("waits to focus a new-chat composer until its initial session data has loaded", () => {
    seedSession();
    mocked.stateRef.current.shouldExposeComposerAsTextbox = true;
    const focusTarget = document.createElement("button");
    document.body.append(focusTarget);
    focusTarget.focus();

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);
    requestTabFocus("tab-1", "agent-composer", "auto");

    expect(document.activeElement).toBe(focusTarget);

    act(() => {
      agentChatStore.getState().replaceMessages("tab-1", []);
      agentChatStore.getState().markStateLoaded("tab-1");
    });

    expect(document.activeElement).toBe(screen.getByRole("textbox"));
    focusTarget.remove();
  });

  it("waits to focus a deferred composer request until its tab becomes active", () => {
    seedSession({ state: "starting" });
    mocked.stateRef.current.shouldExposeComposerAsTextbox = true;
    const focusTarget = document.createElement("button");
    document.body.append(focusTarget);
    focusTarget.focus();

    const view = render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive={false} />);
    requestTabFocus("tab-1", "agent-composer", "manual");

    act(() => {
      agentChatStore.getState().setSessionState("tab-1", "idle");
    });

    expect(document.activeElement).toBe(focusTarget);

    view.rerender(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(document.activeElement).toBe(screen.getByRole("textbox"));
    focusTarget.remove();
  });

  it("shows a turn error when sending fails instead of an unhandled rejection", async () => {
    seedSession();
    mocked.sendAgentPrompt.mockRejectedValue(new Error("pi session not found: session-1"));

    const { fireEvent } = await import("@testing-library/react");

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    // Drive the composer draft + submit through the captured RichComposer props.
    act(() => {
      mocked.stateRef.current.latestRichComposerProps?.onChange?.("hello");
    });
    act(() => {
      void mocked.stateRef.current.latestRichComposerProps?.onSubmit?.("hello");
    });

    await waitFor(() => {
      expect(mocked.sendAgentPrompt).toHaveBeenCalledWith({
        tabId: "tab-1",
        sessionId: "session-1",
        message: "hello",
      });
    });
    await waitFor(() => {
      expect(screen.getByText("pi session not found: session-1")).toBeTruthy();
    });
  });

  it("renders voice input beside the agent chat submit control", () => {
    seedSession();

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(screen.getByRole("button", { name: "Click to record voice input" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit" })).toBeTruthy();
  });

  it("sends the chosen thinking level for the current model", async () => {
    const flashModel: AgentModel = {
      id: "deepseek/deepseek-v4-flash",
      name: "DeepSeek V4 Flash",
      provider: "deepseek",
      reasoning: true,
      thinkingLevelMap: { minimal: null, low: null, medium: null, high: "high", max: "max" },
    };
    seedSession({ currentModel: flashModel, availableModels: [flashModel], thinkingLevel: "off" });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    act(() => {
      mocked.stateRef.current.latestAgentModelSelectorProps.onThinkingLevelSelect?.("high");
    });
    await waitFor(() => {
      expect(mocked.setAgentThinkingLevel).toHaveBeenCalledWith({
        tabId: "tab-1",
        sessionId: "session-1",
        level: "high",
      });
    });
  });

  it("keeps the message-list working indicator visible while the session is running even with a trailing message", () => {
    seedSession({
      state: "running",
      messages: [
        {
          id: "assistant-1",
          role: "assistant",
          content: [{ type: "text", text: "Working on it" }],
        },
      ],
      streamingMessage: {
        id: "assistant-stream",
        role: "assistant",
        content: [{ type: "text", text: "Still going" }],
      },
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(screen.getByTestId("agent-message-list").textContent).toBe("working");
  });

  it("publishes chat-tab visibility changes to the stream buffer", () => {
    seedSession();

    const { rerender } = render(
      <AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive={false} />,
    );

    expect(mocked.setAgentChatStreamTabVisible).toHaveBeenCalledWith("tab-1", false);

    rerender(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(mocked.setAgentChatStreamTabVisible).toHaveBeenLastCalledWith("tab-1", true);
  });

  it("shows pending select requests with visible option descriptions and supports cancelling", async () => {
    seedSession({
      pendingUiRequest: {
        id: "request-select-1",
        method: "select",
        title: "Deploy to production?",
        options: [
          { value: "Yes", label: "Yes", description: "Release immediately" },
          { value: "No", label: "No", description: "Keep the current environment" },
        ],
        selectionMode: "single",
      },
    });

    const { fireEvent } = await import("@testing-library/react");

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    const pendingPrompt = screen.getByTestId("agent-pending-ui-prompt");

    expect(within(pendingPrompt).getByText("Deploy to production?")).toBeTruthy();
    expect(within(pendingPrompt).getByRole("button", { name: "Yes Release immediately" })).toBeTruthy();
    expect(within(pendingPrompt).getByRole("button", { name: "No Keep the current environment" })).toBeTruthy();

    fireEvent.click(within(pendingPrompt).getByRole("button", { name: "common.actions.cancel" }));

    await waitFor(() => {
      expect(mocked.respondToAgentExtensionUiRequest).toHaveBeenCalledWith({
        tabId: "tab-1",
        sessionId: "session-1",
        requestId: "request-select-1",
        cancelled: true,
      });
    });
  });

  it("supports custom responses in pending select requests and allows going back", async () => {
    seedSession({
      pendingUiRequest: {
        id: "request-select-custom-1",
        method: "select",
        title: "What would you like me to do?",
        options: [
          { value: "Inspect code", label: "Inspect code" },
          { value: "Edit code", label: "Edit code" },
        ],
        placeholder: "Type your answer",
        allowFreeform: true,
        selectionMode: "single",
      },
    });

    const { fireEvent } = await import("@testing-library/react");

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    fireEvent.click(screen.getByRole("button", { name: "agentChat.askUser.prompt.customResponse" }));

    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: "common.actions.back" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "common.actions.back" }));

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Inspect code" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "agentChat.askUser.prompt.customResponse" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Custom request" } });
    fireEvent.click(screen.getByRole("button", { name: "common.actions.submit" }));

    await waitFor(() => {
      expect(mocked.respondToAgentExtensionUiRequest).toHaveBeenCalledWith({
        tabId: "tab-1",
        sessionId: "session-1",
        requestId: "request-select-custom-1",
        value: "__ask_user_freeform__",
      });
    });

    act(() => {
      agentChatStore.getState().setPendingUiRequest("tab-1", {
        id: "request-select-custom-2",
        method: "input",
        title: "Type your answer",
        placeholder: "Type your answer",
      });
    });

    await waitFor(() => {
      expect(mocked.respondToAgentExtensionUiRequest).toHaveBeenCalledWith({
        tabId: "tab-1",
        sessionId: "session-1",
        requestId: "request-select-custom-2",
        value: "Custom request",
        confirmed: undefined,
      });
    });
  });

  it("renders ask_user multi-select input requests as a checklist with descriptions and confirm", async () => {
    seedSession({
      pendingUiRequest: {
        id: "request-input-1",
        method: "input",
        title: "Which options?",
        options: [
          { index: 1, value: "A", label: "A", description: "First option" },
          { index: 2, value: "B", label: "B", description: "Second option" },
        ],
        placeholder: "Type your answer",
        allowFreeform: false,
        selectionMode: "multiple",
      },
    });

    const { fireEvent } = await import("@testing-library/react");

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    const pendingPrompt = screen.getByTestId("agent-pending-ui-prompt");

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(within(pendingPrompt).getByText("A")).toBeTruthy();
    expect(within(pendingPrompt).getByText("First option")).toBeTruthy();
    expect(within(pendingPrompt).getByText("B")).toBeTruthy();
    expect(within(pendingPrompt).getByText("Second option")).toBeTruthy();
    expect(within(pendingPrompt).getByRole("button", { name: "common.actions.confirm" }).hasAttribute("disabled")).toBe(
      true,
    );

    fireEvent.click(within(pendingPrompt).getByText("A"));
    fireEvent.click(within(pendingPrompt).getByText("B"));
    fireEvent.click(within(pendingPrompt).getByRole("button", { name: "common.actions.confirm" }));

    await waitFor(() => {
      expect(mocked.respondToAgentExtensionUiRequest).toHaveBeenCalledWith({
        tabId: "tab-1",
        sessionId: "session-1",
        requestId: "request-input-1",
        value: "1, 2",
        confirmed: undefined,
      });
    });
  });

  it("supports custom responses in pending multi-select requests and allows going back", async () => {
    seedSession({
      pendingUiRequest: {
        id: "request-input-custom-1",
        method: "input",
        title: "Which options?",
        options: [
          { index: 1, value: "A", label: "A" },
          { index: 2, value: "B", label: "B" },
        ],
        placeholder: "Type your answer",
        allowFreeform: true,
        selectionMode: "multiple",
      },
    });

    const { fireEvent } = await import("@testing-library/react");

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    fireEvent.click(screen.getByRole("button", { name: "agentChat.askUser.prompt.customResponse" }));

    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: "common.actions.back" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "common.actions.back" }));

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("button", { name: "A" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "agentChat.askUser.prompt.customResponse" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Something else entirely" } });
    fireEvent.click(screen.getByRole("button", { name: "common.actions.submit" }));

    await waitFor(() => {
      expect(mocked.respondToAgentExtensionUiRequest).toHaveBeenCalledWith({
        tabId: "tab-1",
        sessionId: "session-1",
        requestId: "request-input-custom-1",
        value: "Something else entirely",
        confirmed: undefined,
      });
    });
  });

  it("passes provider and full model id through unchanged when selecting a model", async () => {
    const currentModel = {
      id: "anthropic.claude-sonnet-4",
      name: "Claude Sonnet 4",
      provider: "anthropic",
    };
    const nextModel = {
      id: "google/gemini-2.5-pro",
      name: "Gemini 2.5 Pro",
      provider: "openrouter",
    };

    seedSession({
      availableModels: [currentModel, nextModel],
      currentModel,
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    await act(async () => {
      await mocked.stateRef.current.latestAgentModelSelectorProps.onModelChange?.(nextModel);
    });

    expect(mocked.setAgentModel).toHaveBeenCalledWith({
      tabId: "tab-1",
      sessionId: "session-1",
      provider: "openrouter",
      modelId: "google/gemini-2.5-pro",
    });
  });

  it("shows the latest turn error in a dedicated alert area", () => {
    seedSession({
      turnError: "Codex error: The usage limit has been reached",
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(screen.getByText("Codex error: The usage limit has been reached")).toBeTruthy();
  });

  it("shows a pending running subagent row above the composer before lifecycle metadata arrives", () => {
    seedSession({
      state: "running",
      streamingMessage: {
        id: "assistant-stream-agent",
        role: "assistant",
        content: [
          {
            type: "toolCall",
            id: "tool-agent-stream",
            name: "Agent",
            arguments: {
              agent: "code-reviewer",
              prompt: "Review the code quality of the services directory and return concise findings.",
            },
          },
        ],
      },
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(screen.getByText("Sub-agents")).toBeTruthy();
    expect(screen.getByText("code-reviewer")).toBeTruthy();
    expect(screen.getByTestId("subagent-row-summary-tool-agent-stream").textContent).toContain(
      "Review the code quality of the services directory",
    );
    expect(screen.getByText("Preparing")).toBeTruthy();
    expect(screen.queryByLabelText("Cancel sub-agent code-reviewer")).toBeNull();
  });

  it("opens a pending running subagent once progress widget provides childSessionId", async () => {
    seedSession({
      state: "running",
      streamingMessage: {
        id: "assistant-stream-agent",
        role: "assistant",
        content: [
          {
            type: "toolCall",
            id: "tool-agent-stream",
            name: "Agent",
            arguments: {
              agent: "code-reviewer",
              prompt: "Review the code quality of the services directory and return concise findings.",
            },
          },
        ],
      },
    });
    agentChatStore.getState().setSubagentProgressTargets("tab-1", [
      {
        agentName: "code-reviewer",
        agentId: "agent-1",
        status: "running",
        childSessionId: "child-session-stream",
      },
    ]);

    const { fireEvent } = await import("@testing-library/react");

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    fireEvent.click(screen.getByTestId("subagent-row-button-tool-agent-stream"));

    await waitFor(() => {
      expect(agentSessionStore.getState().sessions["child-session-stream"]).toMatchObject({
        workspaceId: "workspace-1",
        cwd: "/tmp/project",
        view: "subagent",
        parentSessionId: "tab-1",
        title: "code-reviewer — Review the code quality of the services directory and return concise findings.",
      });
    });
    expect(mocked.openInOppositePane).toHaveBeenCalledWith("child-session-stream", "tab-1");
  });

  it("does not offer cancel for a preparing subagent with a progress target", () => {
    seedSession({
      state: "running",
      streamingMessage: {
        id: "assistant-stream-agent",
        role: "assistant",
        content: [
          {
            type: "toolCall",
            id: "tool-agent-stream",
            name: "Agent",
            arguments: {
              agent: "code-reviewer",
              prompt: "Review the code quality of the services directory and return concise findings.",
            },
          },
        ],
      },
    });
    agentChatStore.getState().setSubagentProgressTargets("tab-1", [
      {
        agentName: "code-reviewer",
        agentId: "agent-cancel-1",
        status: "running",
      },
    ]);

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(screen.getByTestId("subagent-row-state-tool-agent-stream").textContent).toBe("Preparing");
    expect(screen.queryByLabelText("Cancel sub-agent code-reviewer")).toBeNull();
  });

  it("renders a one-line subagent row above the composer and wires open/cancel actions", async () => {
    seedSession({
      messages: [
        createSubagentLifecycleMessage({
          id: "subagent-start-1",
          event: "started",
          agentId: "agent-1",
          agentName: "Builder",
          title: "Builder — implement the chat row UI",
          summary: "implement the chat row UI with ellipsis and split pane behavior",
          childSessionId: "child-session-1",
        }),
      ],
    });

    const { fireEvent } = await import("@testing-library/react");

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(screen.getByText("Sub-agents")).toBeTruthy();
    expect(screen.getByText("Builder")).toBeTruthy();
    const summary = screen.getByTestId("subagent-row-summary-child-session-1");
    expect(summary.className).toContain("MuiTypography-noWrap");
    expect(screen.getByTestId("subagent-row-running-icon-child-session-1")).toBeTruthy();

    fireEvent.click(screen.getByTestId("subagent-row-button-child-session-1"));
    expect(agentSessionStore.getState().sessions["child-session-1"]).toMatchObject({
      view: "subagent",
      parentSessionId: "tab-1",
      title: "Builder — implement the chat row UI",
    });
    expect(mocked.openInOppositePane).toHaveBeenCalledWith("child-session-1", "tab-1");

    fireEvent.click(screen.getByLabelText("Cancel sub-agent Builder"));
    expect(mocked.cancelSubagentRun).toHaveBeenCalledWith({
      tabId: "tab-1",
      sessionId: "session-1",
      rowKey: "child-session-1",
      agentId: "agent-1",
      agentName: "Builder",
      childSessionId: "child-session-1",
    });
    expect(mocked.openInOppositePane).toHaveBeenCalledTimes(1);
  });

  it("drops sub-agent rows started before the process died instead of rendering them", () => {
    seedSession({
      state: "idle",
      messages: [
        {
          ...createSubagentLifecycleMessage({
            id: "subagent-start-old",
            event: "started",
            agentId: "agent-1",
            agentName: "Builder",
            title: "Builder — interrupted work",
            summary: "interrupted work",
            childSessionId: "child-session-old",
          }),
          timestamp: 1_700_000_000_000,
        },
      ],
    });
    agentChatStore.getState().setSubagentSessionEndedAt("tab-1", Date.now());

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    // Interrupted history is no longer a live "Running sub-agents" row.
    expect(screen.queryByTestId("subagent-row-interrupted-child-session-old")).toBeNull();
    expect(screen.queryByTestId("subagent-row-button-child-session-old")).toBeNull();
    expect(screen.queryByText("Sub-agents")).toBeNull();
  });

  it("keeps sub-agent rows started after the process death live and cancellable", () => {
    seedSession({
      state: "idle",
      messages: [
        {
          ...createSubagentLifecycleMessage({
            id: "subagent-start-new",
            event: "started",
            agentId: "agent-2",
            agentName: "Builder",
            title: "Builder — live work",
            summary: "live work",
            childSessionId: "child-session-new",
          }),
          timestamp: Date.now() + 10_000,
        },
      ],
    });
    agentChatStore.getState().setSubagentSessionEndedAt("tab-1", Date.now());

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    expect(screen.queryByTestId("subagent-row-interrupted-child-session-new")).toBeNull();
    expect(screen.getByLabelText("Cancel sub-agent Builder")).toBeTruthy();
  });

  it("uses pushed parent-session data without starting a second Pi session for a running subagent", async () => {
    agentChatStore.getState().initSession("parent-session-1", "parent-session-1");
    agentChatStore.getState().setSubagentLiveTranscripts("parent-session-1", {
      "session-1": [{ id: "child-message-1", role: "assistant", content: [{ type: "text", text: "Working" }] }],
    });

    render(
      <AgentChatView
        tabId="session-1"
        workspaceId="workspace-1"
        cwd="/tmp/project"
        sessionId="session-1"
        sessionView="subagent-detail"
        subagentParentSessionId="parent-session-1"
        isActive
      />,
    );

    await waitFor(() => {
      expect(agentChatStore.getState().sessionsByTabId["session-1"]?.messages).toEqual([
        { id: "child-message-1", role: "assistant", content: [{ type: "text", text: "Working" }] },
      ]);
    });
    expect(mocked.ensurePiSession).not.toHaveBeenCalled();
  });

  it("uses the parent model in a subagent footer when the child model is unavailable", () => {
    const parentModel: AgentModel = {
      id: "anthropic/claude-opus-4",
      name: "Claude Opus 4",
      provider: "Anthropic",
    };
    const store = agentChatStore.getState();
    store.initSession("tab-1", "session-1");
    store.initSession("parent-session-1", "parent-session-1");
    store.setCurrentModel("parent-session-1", parentModel);

    render(
      <AgentChatView
        tabId="tab-1"
        workspaceId="workspace-1"
        cwd="/tmp/project"
        sessionView="subagent-detail"
        subagentParentSessionId="parent-session-1"
        isActive
      />,
    );

    expect(screen.getByText("Model: Anthropic / Claude Opus 4")).toBeTruthy();

    store.removeSession("parent-session-1");
  });

  it("shows the child model in a subagent footer instead of falling back to the parent model", () => {
    const parentModel: AgentModel = {
      id: "anthropic/claude-opus-4",
      name: "Claude Opus 4",
      provider: "Anthropic",
    };
    const store = agentChatStore.getState();
    store.initSession("tab-1", "session-1");
    store.initSession("parent-session-1", "parent-session-1");
    store.setCurrentModel("parent-session-1", parentModel);
    store.setCurrentModel("tab-1", {
      id: "deepseek/deepseek-chat",
      name: "DeepSeek Chat",
      provider: "deepseek",
      reasoning: false,
      contextWindow: 64000,
    });

    render(
      <AgentChatView
        tabId="tab-1"
        workspaceId="workspace-1"
        cwd="/tmp/project"
        sessionView="subagent-detail"
        subagentParentSessionId="parent-session-1"
        isActive
      />,
    );

    expect(screen.getByText("Model: deepseek / DeepSeek Chat")).toBeTruthy();

    store.removeSession("parent-session-1");
  });

  it("shows the child session thinking level in a subagent footer", () => {
    seedSession({ thinkingLevel: "low" });

    render(
      <AgentChatView
        tabId="tab-1"
        workspaceId="workspace-1"
        cwd="/tmp/project"
        sessionView="subagent-detail"
        subagentParentSessionId="parent-session-1"
        isActive
      />,
    );

    expect(screen.getByText("Thinking: Low")).toBeTruthy();
    expect(screen.getByText("Model: Claude Sonnet 4")).toBeTruthy();
  });

  it("omits the thinking-level caption when the child session has no recorded level", () => {
    seedSession({ thinkingLevel: null });

    render(
      <AgentChatView
        tabId="tab-1"
        workspaceId="workspace-1"
        cwd="/tmp/project"
        sessionView="subagent-detail"
        subagentParentSessionId="parent-session-1"
        isActive
      />,
    );

    expect(screen.queryByText(/Thinking:/)).toBeNull();
    expect(screen.getByText("Model: Claude Sonnet 4")).toBeTruthy();
  });

  it("renders subagent detail as read-only without interactive cancellation", async () => {
    seedSession({
      state: "running",
      messages: [
        createChildSessionMetadataMessage({
          id: "child-session-meta-1",
          agentId: "agent-1",
          agentName: "Builder",
          childSessionId: "session-1",
          parentSessionId: "parent-session-1",
        }),
        {
          id: "assistant-1",
          role: "assistant",
          content: [{ type: "text", text: "child transcript" }],
        },
      ],
    });

    render(
      <AgentChatView
        tabId="tab-1"
        workspaceId="workspace-1"
        cwd="/tmp/project"
        sessionView="subagent-detail"
        subagentParentSessionId="parent-session-1"
        isActive
      />,
    );

    expect(screen.queryByTestId("rich-composer")).toBeNull();
    expect(screen.queryByTestId("agent-model-selector")).toBeNull();
    expect(screen.queryByLabelText("Cancel sub-agent")).toBeNull();
  });

  it("does not show subagent detail cancellation when the child tab is not locally marked running", async () => {
    seedSession({
      state: "idle",
      messages: [
        createChildSessionMetadataMessage({
          id: "child-session-meta-idle-1",
          agentId: "agent-1",
          agentName: "Builder",
          childSessionId: "session-1",
          parentSessionId: "parent-session-1",
        }),
      ],
    });

    render(
      <AgentChatView
        tabId="tab-1"
        workspaceId="workspace-1"
        cwd="/tmp/project"
        sessionView="subagent-detail"
        subagentParentSessionId="parent-session-1"
        isActive
      />,
    );

    expect(screen.queryByLabelText("Cancel sub-agent")).toBeNull();
  });

  it("does not rerender composer or model controls for transcript-only streaming updates", () => {
    seedSession({
      state: "running",
      messages: [
        {
          id: "assistant-1",
          role: "assistant",
          content: [{ type: "text", text: "Existing message" }],
        },
      ],
      streamingMessage: {
        id: "assistant-stream",
        role: "assistant",
        content: [{ type: "text", text: "before flush" }],
      },
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);
    expect(screen.getByTestId("rich-composer")).toBeTruthy();
    expect(screen.getByTestId("agent-model-selector")).toBeTruthy();

    mocked.stateRef.current.richComposerRenderCount = 0;
    mocked.stateRef.current.agentModelSelectorRenderCount = 0;

    act(() => {
      agentChatStore.getState().updateStreamingMessage("tab-1", {
        id: "assistant-stream",
        role: "assistant",
        content: [{ type: "text", text: "streaming delta" }],
      });
    });

    expect(mocked.stateRef.current.richComposerRenderCount).toBe(0);
    expect(mocked.stateRef.current.agentModelSelectorRenderCount).toBe(0);
  });

  it("opens the provider credential dialog from the model popup add-provider entry", async () => {
    seedSession({
      state: "idle",
      availableModels: [{ id: "anthropic/claude-sonnet-4", provider: "anthropic", name: "Claude Sonnet 4" }],
      currentModel: { id: "anthropic/claude-sonnet-4", provider: "anthropic", name: "Claude Sonnet 4" },
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    await waitFor(() => {
      expect(screen.getByTestId("add-provider-button")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("add-provider-button"));

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(mocked.stateRef.current.latestProviderCredentialDialogProps?.mode).toBe("add");
  });

  it("refreshes models after a provider save without restarting the session when the provider is visible", async () => {
    seedSession({
      state: "idle",
      availableModels: [{ id: "deepseek/deepseek-chat", provider: "deepseek", name: "deepseek-chat" }],
      currentModel: { id: "deepseek/deepseek-chat", provider: "deepseek", name: "deepseek-chat" },
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    await waitFor(() => {
      expect(screen.getByTestId("add-provider-button")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("add-provider-button"));
    const dialogProps = mocked.stateRef.current.latestProviderCredentialDialogProps;
    expect(dialogProps).not.toBeNull();

    await act(async () => {
      await dialogProps?.onSaved("deepseek");
    });

    expect(mocked.fetchAgentModels).toHaveBeenCalledWith({ tabId: "tab-1", sessionId: "session-1" });
    expect(mocked.stopPiSession).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("restarts the pi session when the saved provider's models are still invisible", async () => {
    seedSession({
      state: "idle",
      availableModels: [{ id: "anthropic/claude-sonnet-4", provider: "anthropic", name: "Claude Sonnet 4" }],
      currentModel: { id: "anthropic/claude-sonnet-4", provider: "anthropic", name: "Claude Sonnet 4" },
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    await waitFor(() => {
      expect(screen.getByTestId("add-provider-button")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("add-provider-button"));
    const dialogProps = mocked.stateRef.current.latestProviderCredentialDialogProps;

    await act(async () => {
      await dialogProps?.onSaved("deepseek");
    });

    expect(mocked.stopPiSession).toHaveBeenCalledWith("tab-1");
    expect(mocked.ensurePiSession).toHaveBeenCalledWith({
      sessionId: "session-1",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
    });
    expect(mocked.fetchAgentModels).toHaveBeenCalled();
  });

  it("never restarts a busy session after a provider save", async () => {
    seedSession({
      state: "running",
      availableModels: [{ id: "anthropic/claude-sonnet-4", provider: "anthropic", name: "Claude Sonnet 4" }],
      currentModel: { id: "anthropic/claude-sonnet-4", provider: "anthropic", name: "Claude Sonnet 4" },
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    await waitFor(() => {
      expect(screen.getByTestId("add-provider-button")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("add-provider-button"));
    const dialogProps = mocked.stateRef.current.latestProviderCredentialDialogProps;

    await act(async () => {
      await dialogProps?.onSaved("deepseek");
    });

    expect(mocked.stopPiSession).not.toHaveBeenCalled();
    expect(mocked.fetchAgentModels).toHaveBeenCalled();
  });

  it("surfaces a session error when the restart fails mid-way", async () => {
    seedSession({
      state: "idle",
      availableModels: [{ id: "anthropic/claude-sonnet-4", provider: "anthropic", name: "Claude Sonnet 4" }],
      currentModel: { id: "anthropic/claude-sonnet-4", provider: "anthropic", name: "Claude Sonnet 4" },
    });

    render(<AgentChatView tabId="tab-1" workspaceId="workspace-1" cwd="/tmp/project" isActive />);

    await waitFor(() => {
      expect(mocked.ensurePiSession).toHaveBeenCalledTimes(1);
    });
    // The next ensurePiSession call is the restart's; make it fail.
    mocked.ensurePiSession.mockRejectedValueOnce(new Error("restart boom"));

    fireEvent.click(screen.getByTestId("add-provider-button"));
    const dialogProps = mocked.stateRef.current.latestProviderCredentialDialogProps;

    await act(async () => {
      await dialogProps?.onSaved("deepseek");
    });

    expect(mocked.stopPiSession).toHaveBeenCalledWith("tab-1");
    expect(agentChatStore.getState().sessionsByTabId["tab-1"]?.state).toBe("error");
    expect(agentChatStore.getState().sessionsByTabId["tab-1"]?.error).toBe("restart boom");
  });
});
