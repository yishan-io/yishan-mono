import { describe, expect, it } from "vitest";
import type { UIQuestion } from "../daemon/generated";
import { EMPTY_QUESTION_DRAFT, draftAnswer, pickOption, requestQuestions, setAnswers } from "./questionSet";

const single: UIQuestion = { kind: "choice", text: "Which?", options: [{ title: "A" }, { title: "B" }] };
const multiple: UIQuestion = { ...single, text: "Which ones?", allowMultiple: true, allowFreeform: true };
const text: UIQuestion = { kind: "text", text: "Name?" };
const confirm: UIQuestion = { kind: "confirm", text: "Sure?" };

describe("requestQuestions", () => {
  it("returns the question alone or the whole set in order", () => {
    expect(requestQuestions({ requestId: "r", question: single })).toEqual([single]);
    expect(requestQuestions({ requestId: "r", question: single, more: [text, confirm] })).toEqual([
      single,
      text,
      confirm,
    ]);
  });
});

describe("pickOption", () => {
  it("moves a single choice and toggles a multiple one", () => {
    const first = pickOption(single, EMPTY_QUESTION_DRAFT, "A");
    expect(pickOption(single, first, "B").picked).toEqual(["B"]);
    const ticked = pickOption(multiple, pickOption(multiple, EMPTY_QUESTION_DRAFT, "B"), "A");
    expect(ticked.picked).toEqual(["B", "A"]);
    expect(pickOption(multiple, ticked, "B").picked).toEqual(["A"]);
  });

  it("answers with the pick again after own text, and keeps the text", () => {
    const draft = pickOption(multiple, { picked: [], text: "mine", usesText: true }, "A");
    expect(draft).toEqual({ picked: ["A"], text: "mine", usesText: false });
  });
});

describe("draftAnswer", () => {
  it("is null until the question is answered", () => {
    for (const question of [single, multiple, text, confirm]) {
      expect(draftAnswer(question, EMPTY_QUESTION_DRAFT)).toBeNull();
    }
    expect(draftAnswer(text, { ...EMPTY_QUESTION_DRAFT, text: "  " })).toBeNull();
    // Own text was opened but not written: the ticks behind it do not count.
    expect(draftAnswer(multiple, { picked: ["A"], text: "", usesText: true })).toBeNull();
  });

  it("answers with ticks in the options' order, own text, text or yes/no", () => {
    expect(draftAnswer(multiple, { picked: ["B", "A"], text: "", usesText: false })).toEqual({
      selections: ["A", "B"],
    });
    expect(draftAnswer(multiple, { picked: ["A"], text: " mine ", usesText: true })).toEqual({ text: "mine" });
    expect(draftAnswer(text, { ...EMPTY_QUESTION_DRAFT, text: "zhe" })).toEqual({ text: "zhe" });
    expect(draftAnswer(confirm, { ...EMPTY_QUESTION_DRAFT, confirmed: false })).toEqual({ confirmed: false });
  });
});

describe("setAnswers", () => {
  it("answers only a complete set, in the questions' order", () => {
    const picked = pickOption(single, EMPTY_QUESTION_DRAFT, "B");
    const written = { ...EMPTY_QUESTION_DRAFT, text: "zhe" };
    expect(setAnswers([single, text], [picked])).toBeNull();
    expect(setAnswers([single, text], [EMPTY_QUESTION_DRAFT, written])).toBeNull();
    expect(setAnswers([single, text], [picked, written])).toEqual({
      answer: { selections: ["B"] },
      moreAnswers: [{ text: "zhe" }],
    });
  });
});
