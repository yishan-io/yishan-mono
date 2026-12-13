// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../../../state/agentChatStore";
import { QuestionSetPrompt } from "./QuestionSetPrompt";

const mocks = vi.hoisted(() => ({ submitQuestionSet: vi.fn() }));

vi.mock("../../../runtime/agentChatBackend", () => ({
  getAgentChatBackend: () => ({ submitQuestionSet: mocks.submitQuestionSet }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => [key, ...Object.values(values ?? {})].join(" "),
  }),
}));
vi.mock("@renderer/domains/preferences", () => ({
  useDisplayPreference: () => ({ width: "full" }),
  definePreference: (preference: unknown) => preference,
}));

const request = {
  id: "set-1",
  method: "select" as const,
  title: "Which DB?",
  originRole: "explore",
  questions: [
    { kind: "choice", text: "Which DB?", context: "Database", options: [{ title: "sqlite" }, { title: "postgres" }] },
    {
      kind: "choice",
      text: "Which checks?",
      context: "Checks",
      options: [{ title: "lint" }, { title: "types" }],
      allowMultiple: true,
      allowFreeform: true,
    },
    { kind: "text", text: "Name?" },
  ],
};

const tab = (header: string, isAnswered: boolean) =>
  screen.getByRole("tab", {
    name: `agentChat.askUser.prompt.${isAnswered ? "answeredTab" : "unansweredTab"} ${header}`,
  });
const submitButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "common.actions.submit" });
const option = (name: string) => screen.getByRole("button", { name });
const show = (onCancel = vi.fn()) => render(<QuestionSetPrompt sessionId="chat" onCancel={onCancel} />);

beforeEach(() => {
  agentChatStore.getState().initSession("chat", "chat");
  agentChatStore.getState().setPendingUiRequest("chat", request);
  mocks.submitQuestionSet.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  agentChatStore.getState().removeSession("chat");
});

describe("QuestionSetPrompt", () => {
  it("shows every question's header, and which subagent asks", () => {
    show();
    expect(tab("Database", false).getAttribute("aria-selected")).toBe("true");
    expect(tab("Checks", false)).toBeTruthy();
    expect(tab("agentChat.askUser.prompt.questionNumber 3", false)).toBeTruthy();
    expect(screen.getByText("agentChat.askUser.prompt.fromSubagent explore")).toBeTruthy();
  });

  it("takes answers in any order, lets them change, and sends them in one submit", async () => {
    show();
    fireEvent.click(tab("agentChat.askUser.prompt.questionNumber 3", false));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "zhe" } });
    fireEvent.click(tab("Checks", false));
    fireEvent.click(option("types"));
    fireEvent.click(option("lint"));
    fireEvent.click(tab("Database", false));
    fireEvent.click(option("sqlite"));
    expect(mocks.submitQuestionSet).not.toHaveBeenCalled();

    fireEvent.click(tab("Checks", true));
    expect(screen.getAllByRole<HTMLInputElement>("checkbox").map((box) => box.checked)).toEqual([true, true]);
    fireEvent.click(tab("Database", true));
    fireEvent.click(option("postgres"));
    expect(screen.getAllByRole<HTMLInputElement>("radio").map((radio) => radio.checked)).toEqual([false, true]);

    fireEvent.click(submitButton());
    await waitFor(() => expect(mocks.submitQuestionSet).toHaveBeenCalledTimes(1));
    expect(mocks.submitQuestionSet).toHaveBeenCalledWith("chat", "set-1", {
      answer: { selections: ["postgres"] },
      moreAnswers: [{ selections: ["lint", "types"] }, { text: "zhe" }],
    });
  });

  it("moves with the arrow keys and cannot be submitted while a question is open", () => {
    show();
    fireEvent.click(option("sqlite"));
    expect(submitButton().disabled).toBe(true);
    const first = tab("Database", true);
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(screen.getByText("Which checks?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "agentChat.askUser.prompt.next" }));
    expect(screen.getByText("Name?")).toBeTruthy();
    expect(submitButton().disabled).toBe(true);
  });

  it("keeps own text and ticks when going back and forth, and when the view is closed and opened", () => {
    const { unmount } = show();
    fireEvent.click(tab("Checks", false));
    fireEvent.click(option("lint"));
    fireEvent.click(option("agentChat.askUser.prompt.customResponse"));
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "only e2e" } });
    fireEvent.click(tab("Database", false));
    unmount();

    // A reattach brings the same request again.
    agentChatStore.getState().setPendingUiRequest("chat", { ...request });
    show();
    fireEvent.click(tab("Checks", true));
    expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("only e2e");
    expect(document.activeElement).not.toBe(screen.getByRole("textbox"));
    fireEvent.click(option("agentChat.askUser.prompt.backToOptions"));
    expect(screen.getAllByRole<HTMLInputElement>("checkbox").map((box) => box.checked)).toEqual([true, false]);
  });

  it("starts empty for another request", () => {
    show();
    fireEvent.click(option("sqlite"));
    agentChatStore.getState().setPendingUiRequest("chat", { ...request, id: "set-2" });
    expect(agentChatStore.getState().sessionsByTabId.chat?.questionSetDraft.answers).toEqual([]);
  });

  it("dismisses the set, and shows why a submit failed", async () => {
    const onCancel = vi.fn();
    show(onCancel);
    fireEvent.click(option("common.actions.cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);

    mocks.submitQuestionSet.mockRejectedValue(new Error("offline"));
    fireEvent.click(option("sqlite"));
    fireEvent.click(tab("Checks", false));
    fireEvent.click(option("lint"));
    fireEvent.click(tab("agentChat.askUser.prompt.questionNumber 3", false));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "zhe" } });
    fireEvent.click(submitButton());
    await waitFor(() => expect(agentChatStore.getState().sessionsByTabId.chat?.turnError).toBe("offline"));
    expect(submitButton().disabled).toBe(false);
  });
});
