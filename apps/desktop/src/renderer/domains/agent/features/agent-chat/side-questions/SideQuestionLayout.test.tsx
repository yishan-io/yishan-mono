// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { SideQuestion, SideQuestionExchange } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../../../state/agentChatStore";
import { composerInboxStore } from "../../../state/composerInboxStore";
import { sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { SideQuestionLayout } from "./SideQuestionLayout";

const daemon = vi.hoisted(() => ({
  items: [] as unknown[],
  ask: vi.fn(),
  retry: vi.fn(),
  cancel: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls({
    "sideQuestion.list": () => ({ sideQuestions: daemon.items }),
    "sideQuestion.ask": daemon.ask,
    "sideQuestion.retry": daemon.retry,
    "sideQuestion.cancel": daemon.cancel,
    "sideQuestion.delete": daemon.remove,
  }),
);
vi.mock("../transcript/AgentMarkdownContent", () => ({
  AgentMarkdownContent: ({ content }: { content: string }) => <div>{content}</div>,
}));

const CHAT = "chat";
const initialPanelState = sideQuestionPanelStore.getState();
const initialInboxState = composerInboxStore.getState();

function exchange(id: string, changes: Partial<SideQuestionExchange> = {}): SideQuestionExchange {
  return {
    id,
    question: `question ${id}`,
    answer: `answer ${id}`,
    state: "done",
    askedAt: 1,
    finishedAt: 2,
    ...changes,
  };
}

function item(id: string, changes: Partial<SideQuestion> = {}): SideQuestion {
  return { id, sessionId: CHAT, exchanges: [exchange(id)], createdAt: 1, ...changes };
}

function renderChat({ isReadOnly = false, hasComposer = true, onKeyDown = vi.fn() } = {}) {
  return renderWithQueryClient(
    // biome-ignore lint/a11y/noStaticElementInteractions: the test wrapper only observes keys that bubble out
    <div onKeyDown={onKeyDown}>
      <SideQuestionLayout sessionId={CHAT} cwd="/repo" isActive isReadOnly={isReadOnly} hasComposer={hasComposer}>
        <p data-message-id="m1">The cache is warm.</p>
        <p data-message-id="m2">Another message.</p>
      </SideQuestionLayout>
    </div>,
    rendererQueryClient,
  );
}

function setChat(unsupportedMethods: string[] = []) {
  agentChatStore.getState().initSession(CHAT, CHAT);
  agentChatStore.setState((state) => ({
    sessionsByTabId: {
      ...state.sessionsByTabId,
      [CHAT]: { ...state.sessionsByTabId[CHAT], hasLoadedState: true, unsupportedMethods } as never,
    },
  }));
}

function select(from: Element, to: Element = from) {
  const range = document.createRange();
  range.setStart(from.firstChild as Node, 0);
  range.setEnd(to.firstChild as Node, 9);
  range.getBoundingClientRect = () => new DOMRect(10, 10, 50, 10);
  act(() => {
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });
}

const open = () => act(() => sideQuestionPanelStore.getState().open(CHAT));
const panel = () => screen.getByRole("complementary");
const rows = () => within(panel()).getAllByTestId("side-question");

beforeEach(() => {
  daemon.items = [];
  daemon.ask.mockImplementation(() => item("new"));
  setChat();
});

afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  vi.clearAllMocks();
  agentChatStore.getState().removeSession(CHAT);
  sideQuestionPanelStore.setState(initialPanelState, true);
  composerInboxStore.setState(initialInboxState, true);
});

describe("SideQuestionLayout", () => {
  it("shows the newest item expanded and the others collapsed, each with its own answers", async () => {
    daemon.items = [item("b"), item("a")];
    renderChat();
    open();

    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.getByText("answer b")).toBeTruthy();
    expect(screen.queryByText("answer a")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "question a" }));
    fireEvent.click(screen.getByRole("button", { name: "question b" }));
    expect(screen.getByText("answer a")).toBeTruthy();
    expect(screen.queryByText("answer b")).toBeNull();
  });

  it("asks about text selected in one message; an empty question is allowed", async () => {
    renderChat();
    select(screen.getByText("The cache is warm."));
    fireEvent.click(screen.getByRole("button", { name: "common.actions.askAside" }));

    const field = within(panel()).getByRole("textbox", { name: "agentChat.sideQuestions.askAboutQuote" });
    fireEvent.keyDown(field, { key: "Enter" });

    await waitFor(() =>
      expect(daemon.ask).toHaveBeenCalledWith({
        sessionId: CHAT,
        question: "",
        quote: { text: "The cache", messageId: "m1" },
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: "agentChat.sideQuestions.askAboutQuote" })).toBeNull(),
    );
  });

  it("quotes text selected in one message into the composer, which takes the focus", () => {
    renderChat();
    select(screen.getByText("The cache is warm."));
    fireEvent.click(screen.getByRole("button", { name: "common.actions.askInChat" }));

    const inbox = composerInboxStore.getState();
    expect(inbox.pendingText[CHAT]).toEqual(["> The cache\n\n"]);
    expect(inbox.focusRequested[CHAT]).toBe(true);
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(window.getSelection()?.isCollapsed).toBe(true);
  });

  it("offers only Ask in chat when the agent has no side questions", () => {
    setChat(["sideQuestion.ask"]);
    renderChat();
    select(screen.getByText("The cache is warm."));

    expect(screen.getByRole("button", { name: "common.actions.askInChat" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "common.actions.askAside" })).toBeNull();
  });

  it("offers only Ask aside when the chat has no composer", () => {
    renderChat({ hasComposer: false });
    select(screen.getByText("The cache is warm."));

    expect(screen.getByRole("button", { name: "common.actions.askAside" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "common.actions.askInChat" })).toBeNull();
  });

  it("offers no Ask for a selection across messages", () => {
    renderChat();
    select(screen.getByText("The cache is warm."), screen.getByText("Another message."));

    expect(screen.queryByRole("button", { name: "common.actions.askAside" })).toBeNull();
    expect(screen.queryByRole("button", { name: "common.actions.askInChat" })).toBeNull();
  });

  it("keeps the typed question when it could not be asked", async () => {
    daemon.ask.mockRejectedValue(new Error("busy"));
    renderChat();
    act(() => sideQuestionPanelStore.getState().startQuestion(CHAT));
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "agentChat.sideQuestions.askAnything" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(daemon.ask).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: "why?" } });
    fireEvent.keyDown(field, { key: "Enter" });

    await waitFor(() => expect(daemon.ask).toHaveBeenCalledTimes(1));
    expect(field.value).toBe("why?");
  });

  it("asks a follow-up within its item", async () => {
    daemon.items = [item("a")];
    renderChat();
    open();
    const field = await screen.findByRole("textbox", { name: "agentChat.sideQuestions.followUp" });
    fireEvent.change(field, { target: { value: "and then?" } });
    fireEvent.keyDown(field, { key: "Enter" });

    await waitFor(() =>
      expect(daemon.ask).toHaveBeenCalledWith({ sessionId: CHAT, sideQuestionId: "a", question: "and then?" }),
    );
  });

  it("keeps the focus in the panel when a question was asked, so Escape still closes it", async () => {
    renderChat();
    act(() => sideQuestionPanelStore.getState().startQuestion(CHAT));
    const field = screen.getByRole("textbox", { name: "agentChat.sideQuestions.askAnything" });
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "why?" } });
    fireEvent.keyDown(field, { key: "Enter" });

    await waitFor(() => expect(field.isConnected).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(panel()));
  });

  it("cancels a waiting question, and retries and deletes a failed one", async () => {
    daemon.items = [
      item("w", { exchanges: [exchange("w", { state: "running", answer: "", finishedAt: 0 })] }),
      item("f", { exchanges: [exchange("f", { state: "failed", answer: "", failure: "unsupported" })] }),
    ];
    renderChat();
    open();
    fireEvent.click(await screen.findByRole("button", { name: "common.actions.cancel" }));
    expect(daemon.cancel).toHaveBeenCalledWith({ sideQuestionId: "w" });

    const failed = rows()[1] as HTMLElement;
    expect(within(failed).getByText("agentChat.sideQuestions.failedBadge")).toBeTruthy();
    fireEvent.click(within(failed).getByRole("button", { name: "question f" }));
    expect(within(failed).getByText("agentChat.sideQuestions.unsupported")).toBeTruthy();
    fireEvent.click(within(failed).getByRole("button", { name: "common.actions.retry" }));
    expect(daemon.retry).toHaveBeenCalledWith({ sideQuestionId: "f" });

    fireEvent.click(within(failed).getByRole("button", { name: "common.actions.more" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "agentChat.sideQuestions.delete" }));
    expect(daemon.remove).toHaveBeenCalledWith({ sideQuestionId: "f" });
  });

  it("shows the text so far of a running answer, which can be cancelled but not brought back yet", async () => {
    daemon.items = [item("w", { exchanges: [exchange("w", { state: "running", answer: "So far", finishedAt: 0 })] })];
    renderChat();
    open();

    expect(await screen.findByText("So far")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "agentChat.sideQuestions.bringBack" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "common.actions.cancel" }));
    expect(daemon.cancel).toHaveBeenCalledWith({ sideQuestionId: "w" });
  });

  it("brings an answer to the composer of the chat", async () => {
    daemon.items = [item("a", { quote: { text: "quoted" } })];
    renderChat();
    open();
    fireEvent.click(await screen.findByRole("button", { name: "agentChat.sideQuestions.bringBack" }));

    expect(composerInboxStore.getState().pendingText[CHAT]).toEqual(["> quoted\n\nanswer a"]);
  });

  it("closes on Escape without telling the tab, and marks an answer that arrives after", async () => {
    daemon.items = [item("a")];
    const onKeyDown = vi.fn();
    const { queryClient } = renderChat({ onKeyDown });
    open();
    await waitFor(() => expect(rows()).toHaveLength(1));
    fireEvent.keyDown(panel(), { key: "Escape" });

    expect(onKeyDown).not.toHaveBeenCalled();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("button", { name: "agentChat.sideQuestions.open" })).toBeTruthy();
    expect(screen.queryByTestId("side-questions-news-dot")).toBeNull();

    daemon.items = [item("a", { exchanges: [exchange("a", { finishedAt: Date.now() + 1000 })] })];
    await act(() => queryClient.invalidateQueries());
    const toggle = await screen.findByRole("button", { name: "agentChat.sideQuestions.openWithNews" });
    expect(screen.getByTestId("side-questions-news-dot")).toBeTruthy();
    fireEvent.click(toggle);
    expect(panel()).toBeTruthy();
  });

  it.each([
    ["an agent without side questions and no composer", () => setChat(["sideQuestion.ask"]), false],
    ["a read-only view", () => setChat(), true],
  ])("shows none of it for %s", async (_, prepare, isReadOnly) => {
    prepare();
    daemon.items = [item("a")];
    renderChat({ isReadOnly, hasComposer: false });
    open();
    select(screen.getByText("The cache is warm."));
    await act(async () => {});

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
