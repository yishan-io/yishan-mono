// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import {
  MIN_SIDE_QUESTION_PANEL_WIDTH,
  SIDE_QUESTION_PANEL_STORAGE_KEY,
  selectSideQuestionPanel,
  sideQuestionPanelStore,
} from "./sideQuestionPanelStore";

const initialState = sideQuestionPanelStore.getState();
const panel = (sessionId: string) => selectSideQuestionPanel(sideQuestionPanelStore.getState(), sessionId);

afterEach(() => sideQuestionPanelStore.setState(initialState, true));

describe("sideQuestionPanelStore", () => {
  it("keeps a question being written while its chat's panel is closed, apart from other chats", () => {
    const { startQuestion, close, discardQuestion } = sideQuestionPanelStore.getState();
    startQuestion("chat", { text: "quoted", messageId: "m1" });
    close("chat");

    expect(panel("chat")).toMatchObject({ isOpen: false, draft: { quote: { text: "quoted", messageId: "m1" } } });
    expect(panel("chat").closedAt).toBeGreaterThan(0);
    expect(panel("other")).toEqual({ isOpen: false, draft: null, expanded: {} });

    discardQuestion("chat");
    expect(panel("chat").draft).toBeNull();
  });

  it("opens on an asked question, expanded", () => {
    sideQuestionPanelStore.getState().showAsked("chat", "q1");

    expect(panel("chat")).toMatchObject({ isOpen: true, expanded: { q1: true } });
  });

  it("stores only the width, and not below the minimum", () => {
    sideQuestionPanelStore.getState().open("chat");
    sideQuestionPanelStore.getState().setWidth(10);

    const stored = JSON.parse(localStorage.getItem(SIDE_QUESTION_PANEL_STORAGE_KEY) ?? "{}");
    expect(stored.state).toEqual({ width: MIN_SIDE_QUESTION_PANEL_WIDTH });
  });
});
