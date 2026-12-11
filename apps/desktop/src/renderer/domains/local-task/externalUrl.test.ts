import { describe, expect, it } from "vitest";
import { formatExternalUrl, isExternalUrl } from "./externalUrl";

describe("isExternalUrl", () => {
  it("accepts http and https URLs only", () => {
    expect(isExternalUrl("https://linear.app/acme/issue/ENG-1")).toBe(true);
    expect(isExternalUrl("http://jira.local/browse/A-1")).toBe(true);
    for (const value of ["", "linear.app/x", "javascript:alert(1)", "file:///etc/passwd", "ftp://h/x"]) {
      expect(isExternalUrl(value)).toBe(false);
    }
  });
});

describe("formatExternalUrl", () => {
  it("drops the scheme and a bare trailing slash", () => {
    expect(formatExternalUrl("https://github.com/acme/app/issues/7")).toBe("github.com/acme/app/issues/7");
    expect(formatExternalUrl("https://linear.app/")).toBe("linear.app");
  });
});
