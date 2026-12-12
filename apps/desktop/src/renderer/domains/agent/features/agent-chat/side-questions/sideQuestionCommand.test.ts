import { describe, expect, it } from "vitest";
import { parseSideQuestion, withSideQuestionCommand } from "./sideQuestionCommand";

describe("the /btw command", () => {
  it.each([
    ["/btw what is this?", "what is this?"],
    ["  /btw two\nlines ", "two\nlines"],
    ["/btw", ""],
    ["/btwx no", null],
    ["so /btw no", null],
  ])("reads %j", (prompt, question) => {
    expect(parseSideQuestion(prompt)).toBe(question);
  });

  it("takes the place of the agent's own", () => {
    const own = { id: "x", category: "command" as const, title: "/btw", description: "theirs" };
    const other = { id: "y", category: "command" as const, title: "/compact", description: "" };
    expect(withSideQuestionCommand([own, other], "ours")).toEqual([
      expect.objectContaining({ title: "/btw", description: "ours" }),
      other,
    ]);
  });
});
