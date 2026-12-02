import { describe, expect, it } from "vitest";
import { agentTone } from "./agentTone";

describe("agentTone", () => {
  it.each([
    ["waiting_input", undefined, "waiting_input"],
    ["waiting_input", "error", "waiting_input"],
    ["waiting_input", "success", "waiting_input"],
    ["running", "error", "failed"],
    ["running", "success", "done"],
    ["running", undefined, "none"],
    ["idle", "error", "failed"],
    ["idle", "success", "done"],
    ["idle", undefined, "none"],
  ] as const)("shows %s with unread %s as %s", (status, unread, tone) => {
    expect(agentTone(status, unread)).toBe(tone);
  });
});
