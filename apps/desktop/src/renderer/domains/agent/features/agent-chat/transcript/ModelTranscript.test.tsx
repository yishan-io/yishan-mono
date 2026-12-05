// @vitest-environment jsdom
import { TabsProvider, inertTabsApi } from "@renderer/app/contracts/tabs";
import { renderWithAppTheme } from "@renderer/testing/renderWithAppTheme";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeIncomingAgentMessage } from "../../../chat/inboundMessage";
import type { AgentMessage } from "../../../chat/types";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { MemoizedTranscriptPane as TranscriptPane } from "../chat/TranscriptPane";

const navigation = vi.hoisted(() => ({ open: vi.fn() }));
// Geometry is outside this integration: mount every real model row deterministically.
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count, getItemKey }: { count: number; getItemKey: (index: number) => string | number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        key: getItemKey(index),
        start: index * 180,
      })),
    getTotalSize: () => count * 180,
    measureElement: vi.fn(),
  }),
}));

const PARENT_TAB = "model-parent";
let parentSessionId = "";
let sessionSequence = 0;
const store = () => agentChatStore.getState();

function getSession(tabId = PARENT_TAB) {
  const session = store().sessionsByTabId[tabId];
  if (!session) throw new Error(`Missing test session: ${tabId}`);
  return session;
}

function renderPane(tabId = PARENT_TAB, isDetail = false) {
  return renderWithAppTheme(
    <TabsProvider value={{ ...inertTabsApi, select: () => {}, openInOppositePane: navigation.open }}>
      <TranscriptPane tabId={tabId} cwd="/project" isActive isReadOnly={isDetail} />
    </TabsProvider>,
  );
}

function createReadOwner(id: string): AgentMessage {
  return {
    id,
    role: "assistant",
    content: [{ type: "toolCall", id: `${id}-call`, name: "read", arguments: { path: `${id}.ts` } }],
  };
}

function expectBefore(first: HTMLElement, second: HTMLElement) {
  expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
}

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
});
beforeEach(() => {
  vi.clearAllMocks();
  parentSessionId = `model-parent-session-${++sessionSequence}`;
  agentChatStore.setState({ sessionsByTabId: {} });
  store().initSession(PARENT_TAB, parentSessionId);
  agentSessionStore.getState().add({
    id: PARENT_TAB,
    workspaceId: "workspace",
    cwd: "/project",
    title: "Parent",
    view: "full",
    status: "live",
  });
});
afterEach(() => {
  cleanup();
  agentChatStore.setState({ sessionsByTabId: {} });
  agentSessionStore.getState().remove(PARENT_TAB);
  agentSessionStore.getState().remove("actual-child");
});

describe("real store → transcript Pane → model rows", () => {
  it("preserves user time and thinking/tool/text reading order through group disclosure", () => {
    const timestamp = new Date(2025, 0, 2, 13, 45).getTime();
    store().appendMessage(PARENT_TAB, { id: "order-user", role: "user", content: "Inspect the source", timestamp });
    store().setSessionState(PARENT_TAB, "running");
    store().setTurnActive(PARENT_TAB, true);
    store().updateStreamingMessage(PARENT_TAB, {
      id: "order-owner",
      role: "assistant",
      content: [
        { type: "text", text: "Before the inspection" },
        { type: "thinking", thinking: "Inspect dependencies first" },
        { type: "toolCall", id: "order-call", name: "read", arguments: { path: "ordered.ts" } },
        { type: "text", text: "After the inspection" },
      ],
    });
    renderPane();
    const user = screen.getByTestId("user-message-row");
    expect(
      within(user).getByText(
        new Date(timestamp).toLocaleTimeString(undefined, {
          hour: "numeric",
          minute: "2-digit",
        }),
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Expand tool calls" }));
    const group = screen.getByTestId("agent-tool-call-group-body");
    expect(within(group).getByText("Thinking")).toBeTruthy();
    expectBefore(user, screen.getByText("Before the inspection"));
    expectBefore(screen.getByText("Before the inspection"), group);
    expectBefore(within(group).getByText("Inspect dependencies first"), within(group).getByText("ordered.ts"));
    expectBefore(group, screen.getByText("After the inspection"));
  });

  it("updates a live executing card to result content and authoritative replacement history", () => {
    const owner = createReadOwner("live-owner");
    store().setSessionState(PARENT_TAB, "running");
    store().setTurnActive(PARENT_TAB, true);
    store().updateStreamingMessage(PARENT_TAB, owner);
    store().applyToolExecution(PARENT_TAB, { callId: "live-owner-call", name: "read", state: "running" });
    renderPane();
    expect(screen.getByTestId("agent-tool-call-group-live")).toBeTruthy();
    expect(screen.getByText("live-owner.ts")).toBeTruthy();
    act(() => {
      store().finalizeStreamingMessage(PARENT_TAB);
      store().appendMessage(PARENT_TAB, {
        id: "live-result",
        role: "toolResult",
        toolCallId: "live-owner-call",
        toolName: "read",
        content: "Live file contents",
      });
      store().applyToolExecution(PARENT_TAB, { callId: "live-owner-call", name: "read", state: "succeeded" });
      store().setTurnActive(PARENT_TAB, false);
      store().setSessionState(PARENT_TAB, "idle");
    });
    expect(screen.queryByTestId("agent-tool-call-group-live")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Expand tool calls" }));
    fireEvent.click(screen.getByText("live-owner.ts"));
    expect(screen.getByText("Live file contents")).toBeTruthy();
    act(() =>
      store().replaceMessages(PARENT_TAB, [
        owner,
        {
          id: "live-result",
          role: "toolResult",
          toolCallId: "live-owner-call",
          toolName: "read",
          content: "History file contents",
        },
      ]),
    );
    expect(screen.getByText("History file contents")).toBeTruthy();
    expect(screen.queryByText("Live file contents")).toBeNull();
    expect(screen.getAllByTestId("agent-turn")).toHaveLength(1);
    expect(screen.getAllByTestId("agent-tool-call-group")).toHaveLength(1);
  });

  it("does not manufacture a turn for an error-only assistant", () => {
    store().replaceMessages(PARENT_TAB, [
      { id: "error-user", role: "user", content: "Keep this prompt" },
      { id: "error-only", role: "assistant", content: [], stopReason: "error", errorMessage: "Provider unavailable" },
    ]);
    store().setSessionState(PARENT_TAB, "idle");
    renderPane();
    expect(screen.getByText("Keep this prompt")).toBeTruthy();
    expect(screen.queryByTestId("agent-turn")).toBeNull();
    expect(screen.queryByText("Provider unavailable")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("keeps no-ID and ownerless bodies readable, including missing state and content", () => {
    const missingContent = normalizeIncomingAgentMessage({
      id: "missing-content",
      role: "toolResult",
      toolCallId: "missing-call",
      toolName: "read",
    });
    if (!missingContent) throw new Error("Expected normalized tool result");
    store().replaceMessages(PARENT_TAB, [
      { id: "no-call", role: "toolResult", toolName: "bash", content: "No call ID body", isError: true },
      { id: "ownerless", role: "toolResult", toolCallId: "unowned-call", toolName: "read", content: "Ownerless body" },
      missingContent,
    ]);
    store().setSessionState(PARENT_TAB, "idle");
    renderPane();
    expect(screen.getByText("No call ID body")).toBeTruthy();
    expect(screen.getByText("Ownerless body")).toBeTruthy();
    expect(screen.getAllByText("read")).toHaveLength(2);
    expect(screen.queryByTestId("agent-turn")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("distinguishes background acceptance from completion and navigates only to the real terminal child", async () => {
    store().appendMessage(PARENT_TAB, {
      id: "delegate-owner",
      role: "assistant",
      content: [
        {
          type: "toolCall",
          id: "delegate-call",
          name: "Agent",
          arguments: { agent: "reader", prompt: "Inspect sources" },
        },
      ],
    });
    store().appendMessage(PARENT_TAB, {
      id: "dispatch-result",
      role: "toolResult",
      toolCallId: "delegate-call",
      toolName: "Agent",
      content: "Accepted sessionId=fake-child",
      details: { runId: "actual-agent", childSessionId: "actual-child", role: "reader", background: true },
    });
    const putRun = (status: string) =>
      store().putYsSubagentRun(PARENT_TAB, {
        runId: "actual-agent",
        childSessionId: "actual-child",
        role: "reader",
        prompt: "",
        background: true,
        toolCallId: "delegate-call",
        status,
        startedAt: 100,
      });
    putRun("queued");
    renderPane();
    fireEvent.click(screen.getByRole("button", { name: "Expand tool calls" }));
    expect(screen.getByText("queued")).toBeTruthy();
    expect(screen.queryByText("completed")).toBeNull();
    expect(screen.queryByRole("button", { name: "Open sub-agent reader" })).toBeNull();
    act(() => putRun("running"));
    expect(screen.getByText("running")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open sub-agent reader" })).toBeNull();
    act(() => putRun("completed"));
    expect(screen.getByText("completed")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Open sub-agent reader" })));
    expect(agentSessionStore.getState().sessions["actual-child"]).toMatchObject({
      workspaceId: "workspace",
      cwd: "/project",
      view: "subagent",
      parentSessionId: PARENT_TAB,
      title: "reader",
    });
    expect(navigation.open).toHaveBeenCalledExactlyOnceWith("actual-child", PARENT_TAB);
  });
});
