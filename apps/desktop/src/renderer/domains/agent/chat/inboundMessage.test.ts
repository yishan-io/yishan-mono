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
    const custom = { role: "custom", customType: "notice", content: "" };
    const started = getId({ ...custom, details: { id: "x", event: "started" } });
    expect(started).not.toBe(getId({ ...custom, details: { id: "x", event: "completed" } }));
    expect(getId({ role: "toolResult", toolCallId: "a" })).not.toBe(getId({ role: "toolResult", toolCallId: "b" }));
  });
});

describe("images", () => {
  const image = { type: "image", data: "aGk=", mimeType: "image/png" };

  it("are kept as a mention, without their data", () => {
    const user = normalizeIncomingAgentMessage({ role: "user", timestamp: 1, content: [image] });
    expect(user?.content).toEqual([{ type: "text", text: "[Image attached]" }]);
    const tool = normalizeIncomingAgentMessage({
      role: "toolResult",
      timestamp: 1,
      toolCallId: "a",
      content: [{ type: "text", text: "shot" }, image],
    });
    expect(tool?.content).toEqual([
      { type: "text", text: "shot" },
      { type: "text", text: "[Image]" },
    ]);
  });
});
