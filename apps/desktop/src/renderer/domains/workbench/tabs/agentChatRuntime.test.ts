import { describe, expect, it } from "vitest";
import { buildTabDataByInput } from "./open";

describe("agent-chat tab runtime", () => {
  it("opens a new chat on the Yishan agent", () => {
    expect(buildTabDataByInput({ kind: "agent-chat", cwd: "/repo" })).toMatchObject({ runtime: "ys" });
  });

  it("opens an existing session on pi unless the caller names the agent", () => {
    expect(buildTabDataByInput({ kind: "agent-chat", cwd: "/repo", sessionId: "s1" })).toMatchObject({ runtime: "pi" });
    expect(
      buildTabDataByInput({ kind: "agent-chat", cwd: "/repo", sessionId: "s1", sessionView: "subagent-detail" }),
    ).toMatchObject({ runtime: "pi" });
    expect(buildTabDataByInput({ kind: "agent-chat", cwd: "/repo", sessionId: "s1", runtime: "ys" })).toMatchObject({
      runtime: "ys",
    });
  });
});
