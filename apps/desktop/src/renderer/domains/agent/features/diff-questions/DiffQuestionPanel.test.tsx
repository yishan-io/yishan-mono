// @vitest-environment jsdom

import { inertTabsApi, TabsProvider } from "@renderer/app/contracts/tabs";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { SideQuestion, SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../../state/agentChatStore";
import { type AgentSession, agentSessionStore } from "../../state/agentSessionStore";
import { diffQuestionStore } from "../../state/diffQuestionStore";
import { sideQuestionPanelStore } from "../../state/sideQuestionPanelStore";
import { DiffQuestionPanel } from "./DiffQuestionPanel";

const daemon = vi.hoisted(() => ({ items: {} as Record<string, unknown[]>, ask: vi.fn() }));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls({
    "sideQuestion.list": ({ sessionId }: { sessionId: string }) => ({ sideQuestions: daemon.items[sessionId] ?? [] }),
    "sideQuestion.ask": daemon.ask,
  }),
);
vi.mock("@renderer/domains/workspace", () => ({
  useWorkspace: (id: string) => (id === "w1" ? { id, localPath: "/repo" } : undefined),
}));
vi.mock("../agent-chat/transcript/AgentMarkdownContent", () => ({
  AgentMarkdownContent: ({ content }: { content: string }) => <div>{content}</div>,
}));

const DIFF = "diff:src/a.ts";
const quote: SideQuestionQuote = {
  text: "-old\n+new",
  file: { path: "src/a.ts", side: "new", startLine: 3, endLine: 3 },
};

const openTab = vi.fn();
const initial = {
  sessions: agentSessionStore.getState(),
  diff: diffQuestionStore.getState(),
  panel: sideQuestionPanelStore.getState(),
};

function chat(id: string, changes: Partial<AgentSession> = {}): AgentSession {
  return { id, workspaceId: "w1", cwd: "/repo", title: `Chat ${id}`, view: "full", status: "live", ...changes };
}

function addChat(session: AgentSession, { answersSideQuestions = true } = {}) {
  agentSessionStore.getState().add(session);
  agentChatStore.getState().initSession(session.id, session.id);
  agentChatStore.setState((state) => ({
    sessionsByTabId: {
      ...state.sessionsByTabId,
      [session.id]: {
        ...state.sessionsByTabId[session.id],
        hasLoadedState: true,
        unsupportedMethods: answersSideQuestions ? [] : ["sideQuestion.ask"],
      } as never,
    },
  }));
}

function sideQuestion(id: string, sessionId: string, itemQuote?: SideQuestionQuote): SideQuestion {
  const exchange = { id, question: `question ${id}`, answer: `answer ${id}`, state: "done", askedAt: 1, finishedAt: 2 };
  return { id, sessionId, exchanges: [exchange], createdAt: 1, ...(itemQuote ? { quote: itemQuote } : {}) };
}

function renderPanel() {
  renderWithQueryClient(
    <TabsProvider value={{ ...inertTabsApi, openInOppositePane: openTab }}>
      <DiffQuestionPanel diffKey={DIFF} workspaceId="w1" />
    </TabsProvider>,
    rendererQueryClient,
  );
  act(() => diffQuestionStore.getState().startQuestion(DIFF, quote));
}

const field = () => screen.getByRole("textbox", { name: /agentChat.diffQuestions.(ask|deeper)Placeholder/ });

beforeEach(() => {
  daemon.items = {};
  daemon.ask.mockImplementation(({ sessionId }: { sessionId: string }) => sideQuestion("new", sessionId, quote));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  for (const id of Object.keys(agentSessionStore.getState().sessions)) agentChatStore.getState().removeSession(id);
  agentSessionStore.setState(initial.sessions, true);
  diffQuestionStore.setState(initial.diff, true);
  sideQuestionPanelStore.setState(initial.panel, true);
  rendererQueryClient.clear();
});

describe("DiffQuestionPanel", () => {
  it("asks the workspace's chat used last, with the quoted lines, and lists its questions about diffs", async () => {
    addChat(chat("a"));
    addChat(chat("b"));
    agentSessionStore.setState({ lastViewedAt: { a: 20, b: 10 } });
    daemon.items.a = [sideQuestion("old", "a", quote), sideQuestion("about-chat", "a", { text: "chat text" })];
    renderPanel();

    expect(screen.getByDisplayValue("a")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "question old" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "question about-chat" })).toBeNull();

    fireEvent.change(field(), { target: { value: "why?" } });
    fireEvent.keyDown(field(), { key: "Enter" });

    await waitFor(() => expect(daemon.ask).toHaveBeenCalledWith({ sessionId: "a", question: "why?", quote }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: /askPlaceholder/ })).toBeNull());
    // The chat's own panel stays as it was.
    expect(sideQuestionPanelStore.getState().panels.a?.isOpen).toBeFalsy();
  });

  it("asks the chat the user chose instead", async () => {
    addChat(chat("a"));
    addChat(chat("b", { agent: "claude" }));
    agentSessionStore.setState({ lastViewedAt: { a: 20, b: 10 } });
    renderPanel();

    fireEvent.mouseDown(screen.getByRole("combobox"));
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    fireEvent.click(options.find((option) => option.dataset.value === "b") as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "common.actions.ask" }));

    await waitFor(() => expect(daemon.ask).toHaveBeenCalledWith({ sessionId: "b", question: "", quote }));
  });

  it("without a chat in the workspace, looks deeper in a new read-only chat beside the diff", () => {
    addChat(chat("elsewhere", { workspaceId: "w2" }));
    renderPanel();

    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("agentChat.diffQuestions.noChat")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "common.actions.ask" })).toBeNull();
    fireEvent.change(field(), { target: { value: "what calls it?" } });
    fireEvent.keyDown(field(), { key: "Enter" });

    const opened = Object.values(agentSessionStore.getState().sessions).find((session) => session.readOnly);
    expect(opened).toMatchObject({ workspaceId: "w1", cwd: "/repo", readOnly: true });
    expect(opened?.agent).toBeUndefined();
    expect(opened?.initialPrompt).toContain("line 3 of src/a.ts");
    expect(opened?.initialPrompt).toContain("what calls it?");
    expect(openTab).toHaveBeenCalledWith(opened?.id, DIFF);
    expect(daemon.ask).not.toHaveBeenCalled();
  });

  it("offers only Look deeper when the chat cannot answer side questions, with the chat's agent", () => {
    addChat(chat("c", { agent: "claude", cwd: "/repo/sub" }), { answersSideQuestions: false });
    renderPanel();

    expect(screen.getByText("agentChat.diffQuestions.cannotAsk")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "common.actions.ask" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "agentChat.diffQuestions.lookDeeper" }));

    const opened = Object.values(agentSessionStore.getState().sessions).find((session) => session.readOnly);
    expect(opened).toMatchObject({ agent: "claude", cwd: "/repo/sub" });
  });
});
