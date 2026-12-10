import { describe, expect, it } from "vitest";

import { parseNotificationTarget } from "@/push/notificationTarget";

describe("parseNotificationTarget", () => {
  it("names the tab of a ys chat or of Claude Code's terminal", () => {
    expect(
      parseNotificationTarget({
        nodeId: "n",
        workspaceId: "w",
        sessionId: "s",
        sessionKind: "ys",
        event: "wait_input",
      }),
    ).toEqual({ nodeId: "n", workspaceId: "w", sessionKey: "ys:s" });
    expect(parseNotificationTarget({ nodeId: "n", workspaceId: "w", sessionId: "t", sessionKind: "claude" })).toEqual({
      nodeId: "n",
      workspaceId: "w",
      sessionKey: "terminal:t",
    });
  });

  it("opens only the workspace without a known session", () => {
    expect(parseNotificationTarget({ nodeId: "n", workspaceId: "w", sessionKind: "claude" })?.sessionKey).toBeNull();
    expect(
      parseNotificationTarget({ nodeId: "n", workspaceId: "w", sessionId: "s", sessionKind: "x" })?.sessionKey,
    ).toBeNull();
  });

  it("ignores pushes that are not about a workspace", () => {
    expect(parseNotificationTarget(null)).toBeNull();
    expect(parseNotificationTarget({ nodeId: "n" })).toBeNull();
    expect(parseNotificationTarget({ nodeId: "", workspaceId: "w" })).toBeNull();
  });
});
