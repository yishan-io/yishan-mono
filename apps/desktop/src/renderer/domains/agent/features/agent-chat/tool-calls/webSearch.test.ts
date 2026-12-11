import { describe, expect, it } from "vitest";
import { formatWebSearchOutput } from "./webSearch";

describe("formatWebSearchOutput", () => {
  it("lists the links and keeps the text, without what is meant for the model", () => {
    const text = [
      'Web search results for query: "q"',
      "",
      'Links: [{"title":"# One [a]","url":"https://one.example/(x)"},{"title":"","url":"https://two.example"}]',
      "",
      "A summary.",
      "",
      "REMINDER: You MUST include the sources above in your response to the user using markdown hyperlinks.",
    ].join("\n");
    expect(formatWebSearchOutput(text)).toBe(
      "- [\\# One \\[a\\]](<https://one.example/(x)>)\n- [https://two.example](<https://two.example>)\n\nA summary.",
    );
  });

  it("does not link anything but a web address, and skips entries without one", () => {
    expect(formatWebSearchOutput('Links: [{"title":"Bad","url":"javascript:alert(1)"},{"title":"None"},null]')).toBe(
      "- Bad",
    );
  });

  it.each(["No results", "Links: [{broken]", 'Web search results for query: "q"'])("keeps %j as it is", (text) => {
    expect(formatWebSearchOutput(text)).toBe(text);
  });
});
