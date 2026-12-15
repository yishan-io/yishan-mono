// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { toastStore } from "@renderer/toast/toastStore";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ConversationPoint } from "@yishan-io/core/daemon/generated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../../../state/agentChatStore";
import { transcriptJumpStore } from "../../../state/transcriptJumpStore";
import { PointsSection } from "./PointsSection";
import { hasPointList } from "./points";

const daemon = vi.hoisted(() => ({ dismiss: vi.fn(), restore: vi.fn(), getMessages: vi.fn() }));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls({
    "points.dismiss": daemon.dismiss,
    "points.restore": daemon.restore,
    "agentSession.getMessages": daemon.getMessages,
  }),
);

const CHAT = "chat";

function point(id: string, changes: Partial<ConversationPoint> = {}): ConversationPoint {
  return {
    id,
    sessionId: CHAT,
    title: `point ${id}`,
    state: "open",
    summary: `summary ${id}`,
    messageId: `e-${id}`,
    quote: "q",
    dismissedAt: 0,
    createdAt: 1,
    updatedAt: 1,
    ...changes,
  };
}

function renderSection(points: ConversationPoint[]) {
  return renderWithQueryClient(
    <PointsSection sessionId={CHAT} points={points} isUpdating={false} />,
    rendererQueryClient,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  agentChatStore.getState().removeSession(CHAT);
  toastStore.setState({ queue: [] });
  transcriptJumpStore.setState({ jump: null });
});

describe("PointsSection", () => {
  it("shows three waiting points, newest first, folds the rest and keeps settled ones folded", () => {
    renderSection([
      ...["1", "2", "3", "4"].map((id) => point(`w${id}`, { state: "waiting", updatedAt: Number(id) })),
      point("o", { state: "not_discussed" }),
      point("s", { state: "settled" }),
    ]);

    const titles = screen.getAllByTestId("conversation-point").map((row) => row.textContent);
    expect(titles.slice(0, 3).map((text) => text?.slice(0, 8))).toEqual(["point w4", "point w3", "point w2"]);
    expect(screen.queryByText("point w1")).toBeNull();
    expect(screen.getByText(/agentChat.points.notDiscussed · summary o/)).toBeTruthy();
    expect(screen.queryByText("point s")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "agentChat.points.more" }));
    fireEvent.click(screen.getByRole("button", { name: "agentChat.points.settled" }));
    expect(screen.getByText("point w1")).toBeTruthy();
    expect(screen.getByText("point s")).toBeTruthy();
  });

  it("dismisses a point with a way to undo it, and shows dismissed ones again from their group", async () => {
    renderSection([point("a"), point("b", { dismissedAt: 5 })]);

    fireEvent.click(screen.getAllByRole("button", { name: "agentChat.points.dismiss" })[0] as HTMLElement);
    await waitFor(() => expect(daemon.dismiss).toHaveBeenCalledWith({ pointId: "a" }));
    await waitFor(() => expect(toastStore.getState().queue[0]?.message).toBe("agentChat.points.dismissed"));
    toastStore.getState().queue[0]?.action?.onClick();
    await waitFor(() => expect(daemon.restore).toHaveBeenCalledWith({ pointId: "a" }));

    fireEvent.click(screen.getByRole("button", { name: "agentChat.points.dismissedGroup" }));
    fireEvent.click(screen.getByRole("button", { name: "agentChat.points.restore" }));
    await waitFor(() => expect(daemon.restore).toHaveBeenCalledWith({ pointId: "b" }));
  });

  it("jumps to a loaded message, and loads older history for one the chat has not loaded", async () => {
    agentChatStore.getState().initSession(CHAT, CHAT);
    agentChatStore
      .getState()
      .replaceMessages(CHAT, [
        { id: "m-new", entryId: "e-new", role: "user", content: "newer", timestamp: 2 } as never,
      ]);
    daemon.getMessages.mockResolvedValue({
      messages: [
        {
          role: "user",
          messageId: "m-old",
          entryId: "e-old",
          timestamp: 1,
          content: [{ type: "text", text: "older" }],
        },
      ],
      hasMore: false,
    });
    renderSection([point("new"), point("old")]);

    fireEvent.click(screen.getByText("point new"));
    await waitFor(() => expect(transcriptJumpStore.getState().jump?.messageId).toBe("e-new"));
    expect(daemon.getMessages).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("point old"));
    await waitFor(() => expect(transcriptJumpStore.getState().jump?.messageId).toBe("e-old"));
    expect(daemon.getMessages).toHaveBeenCalledWith({ sessionId: CHAT, beforeEntryId: "e-new", limit: 500 });
    expect(agentChatStore.getState().sessionsByTabId[CHAT]?.messages.map((m) => m.id)).toEqual(["m-old", "m-new"]);
  });
});

describe("hasPointList", () => {
  it("needs two points that are not dismissed", () => {
    expect(hasPointList([point("a")])).toBe(false);
    expect(hasPointList([point("a"), point("b", { dismissedAt: 1 })])).toBe(false);
    expect(hasPointList([point("a"), point("b")])).toBe(true);
  });
});
