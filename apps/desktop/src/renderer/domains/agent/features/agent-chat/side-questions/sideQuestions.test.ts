import type { SideQuestion, SideQuestionExchange } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";
import { hasNewsSince, quoteToComposerText, toComposerText } from "./sideQuestions";

const exchange = (changes: Partial<SideQuestionExchange> = {}): SideQuestionExchange => ({
  id: "e1",
  question: "Why?",
  answer: "Because.\n",
  state: "done",
  askedAt: 10,
  finishedAt: 20,
  ...changes,
});

const item = (changes: Partial<SideQuestion> = {}): SideQuestion => ({
  id: "q1",
  sessionId: "chat",
  exchanges: [exchange()],
  createdAt: 10,
  ...changes,
});

describe("toComposerText", () => {
  it("quotes every line of what the answer is about", () => {
    expect(toComposerText(item({ quote: { text: "one\n\ntwo" } }), exchange())).toBe("> one\n>\n> two\n\nBecause.");
  });

  it("quotes the question when there is no quote", () => {
    expect(toComposerText(item(), exchange())).toBe("> Why?\n\nBecause.");
  });
});

describe("hasNewsSince", () => {
  it.each([
    ["an answer after it", exchange(), 15, true],
    ["a failure after it", exchange({ state: "failed" }), 15, true],
    ["an answer before it", exchange(), 25, false],
    ["a cancelled question", exchange({ state: "cancelled" }), 15, false],
    ["a waiting question", exchange({ state: "running", finishedAt: 0 }), 5, false],
    ["a panel that was never closed", exchange(), undefined, false],
  ])("tells %s", (_, last, since, expected) => {
    expect(hasNewsSince([item({ exchanges: [last] })], since)).toBe(expected);
  });
});

describe("quoteToComposerText", () => {
  it("quotes text of the chat as a block quote, with an empty line after it", () => {
    expect(quoteToComposerText({ text: " one\n\ntwo \n", messageId: "m1" })).toBe("> one\n>\n> two\n\n");
  });

  it("gives lines of a diff with their place, in a diff block", () => {
    const file = { path: "src/a.ts", side: "new" as const, startLine: 2, endLine: 3 };
    expect(quoteToComposerText({ text: "+a\n-b", file })).toBe("src/a.ts:2-3\n```diff\n+a\n-b\n```\n\n");
  });

  it("makes the fence longer than backticks in the lines", () => {
    const file = { path: "README.md", side: "new" as const, startLine: 4, endLine: 4 };
    expect(quoteToComposerText({ text: "+```ts", file })).toBe("README.md:4\n````diff\n+```ts\n````\n\n");
  });
});
