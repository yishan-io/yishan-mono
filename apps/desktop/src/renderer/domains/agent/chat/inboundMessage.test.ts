import { describe, expect, it } from "vitest";
import { normalizeIncomingAgentMessage } from "./inboundMessage";

describe("message ids", () => {
  const getId = (message: Record<string, unknown>) =>
    normalizeIncomingAgentMessage({ role: "user", timestamp: 1, content: "a", ...message })?.id;

  it("are the same each time a message is received", () => {
    expect(getId({})).toBe(getId({}));
  });

  it("stay the same while an answer streams", () => {
    expect(getId({ role: "assistant" })).toBe(getId({ role: "assistant", content: "a longer answer" }));
  });

  it("differ for messages of one millisecond", () => {
    expect(getId({})).not.toBe(getId({ content: "b" }));
    const custom = { role: "custom", customType: "pi-subagent-child", content: "" };
    const started = getId({ ...custom, details: { agentId: "x", event: "started" } });
    expect(started).not.toBe(getId({ ...custom, details: { agentId: "x", event: "completed" } }));
    expect(getId({ role: "toolResult", toolCallId: "a" })).not.toBe(getId({ role: "toolResult", toolCallId: "b" }));
  });
});
