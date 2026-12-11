import { describe, expect, it } from "vitest";

import { runTarget } from "@/automations/runTarget";
import type { WorkspaceSession } from "@/workspaces/workspaceSessions";

const chat: WorkspaceSession = {
  key: "ys:s1",
  kind: "ys",
  surface: "chat",
  sessionId: "s1",
  workspaceId: "w1",
  title: "",
  status: "idle",
};
const open = new Set(["w1"]);

describe("runTarget", () => {
  it("opens the run's chat while it is one of the phone's tabs", () => {
    expect(runTarget({ sessionId: "s1", workspaceId: "w1" }, [chat], open)).toEqual({
      workspaceId: "w1",
      sessionKey: "ys:s1",
    });
  });

  it("opens only the workspace when the chat has ended", () => {
    expect(runTarget({ sessionId: "gone", workspaceId: "w1" }, [chat], open)).toEqual({
      workspaceId: "w1",
      sessionKey: null,
    });
  });

  it("opens nothing for a run without a chat or an open workspace", () => {
    expect(runTarget({ sessionId: "gone", workspaceId: null }, [chat], open)).toBeNull();
    expect(runTarget({ sessionId: null, workspaceId: "closed" }, [chat], open)).toBeNull();
  });
});
