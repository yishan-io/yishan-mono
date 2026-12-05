import { describe, expect, it } from "vitest";
import { contextLinkArgument, contextLinkFromArgv, defaultContextLinkName } from "./contextLink";

describe("contextLinkFromArgv", () => {
  it("reads the link name the main process passed", () => {
    expect(contextLinkFromArgv(["electron", `${contextLinkArgument}.dev-context`])).toBe(".dev-context");
  });

  it("falls back to the default home's link", () => {
    expect(contextLinkFromArgv(["electron"])).toBe(defaultContextLinkName);
    expect(contextLinkFromArgv([contextLinkArgument])).toBe(defaultContextLinkName);
  });
});
