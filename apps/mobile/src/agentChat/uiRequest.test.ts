import { describe, expect, it } from "vitest";

import { requestForm, selectionAnswer } from "./uiRequest";

const request = (question: Record<string, unknown>) =>
  ({ requestId: "r", question: { text: "?", ...question } }) as Parameters<typeof requestForm>[0];

describe("requestForm", () => {
  it("asks yes/no, text or options as the question says", () => {
    expect(requestForm(request({ kind: "confirm" }))).toEqual({ kind: "confirm" });
    expect(requestForm(request({ kind: "text", placeholder: "name" }))).toEqual({ kind: "text", placeholder: "name" });
    expect(
      requestForm(request({ kind: "select", options: [{ title: "A" }], allowMultiple: true, allowFreeform: true })),
    ).toEqual({ kind: "choice", options: [{ title: "A" }], isMultiple: true, allowsText: true });
  });
});

describe("selectionAnswer", () => {
  it("answers with the picked titles, and cancels without a pick", () => {
    expect(selectionAnswer(["A", "B"])).toEqual({ selections: ["A", "B"] });
    expect(selectionAnswer([])).toEqual({ cancelled: true });
  });
});
