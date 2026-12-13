import { EMPTY_QUESTION_DRAFT, setAnswers } from "@yishan-io/core/agentChat";
import { beforeEach, describe, expect, it } from "vitest";

import { useQuestionSetStore } from "./questionSetStore";

const store = () => useQuestionSetStore.getState();
const text = (value: string) => ({ ...EMPTY_QUESTION_DRAFT, text: value });
const questions = ["One?", "Two?", "Three?"].map((question) => ({ kind: "text", text: question }));

beforeEach(() => useQuestionSetStore.setState({ drafts: {} }));

describe("questionSetStore", () => {
  it("keeps answers given in any order until the set is complete", () => {
    store().showQuestion("r", 2);
    store().setAnswer("r", text("3"));
    store().showQuestion("r", 0);
    store().setAnswer("r", text("1"));
    expect(setAnswers(questions, store().drafts.r?.answers ?? [])).toBeNull();

    store().showQuestion("r", 1);
    store().setAnswer("r", text("2"));
    store().showQuestion("r", 0);
    store().setAnswer("r", text("changed"));
    expect(setAnswers(questions, store().drafts.r?.answers ?? [])).toEqual({
      answer: { text: "changed" },
      moreAnswers: [{ text: "2" }, { text: "3" }],
    });
  });

  it("keeps each request's answers apart and forgets a finished one", () => {
    store().setAnswer("a", text("a"));
    store().setAnswer("b", text("b"));
    store().forget("a");
    expect(store().drafts).toEqual({ b: { current: 0, answers: [text("b")] } });
  });
});
