import { describe, expect, it } from "vitest";
import { parseWorkspacePath } from "./workspacePath";

describe("parseWorkspacePath", () => {
  it("parses workspace and session focus metadata from workspace paths", () => {
    expect(parseWorkspacePath("/?workspaceId=workspace-1&sessionId=session-1")).toEqual({
      workspaceId: "workspace-1",
      sessionId: "session-1",
      tabId: undefined,
    });
    expect(parseWorkspacePath("/?workspaceId=workspace-1&tabId=tab-1")).toEqual({
      workspaceId: "workspace-1",
      tabId: "tab-1",
      sessionId: undefined,
    });
  });

  it("returns empty focus metadata for non-workspace paths or blank params", () => {
    expect(parseWorkspacePath("/repos?workspaceId=workspace-1&sessionId=session-1")).toEqual({});
    expect(parseWorkspacePath("/settings?workspaceId=workspace-1&sessionId=session-1")).toEqual({});
    expect(parseWorkspacePath("/?workspaceId=   &sessionId= ")).toEqual({});
  });
});
