import { beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ call: vi.fn() }));

vi.mock("@/connection/connectionActions", () => ({ getDaemonClient: () => ({ call: mocked.call }) }));

const { answerRequest, chooseModel, chooseThinkingLevel } = await import("./chatActions");
const { ThinkingLevelUnavailableError } = await import("./errors");

const rpcError = (code: number, message: string) => Object.assign(new Error(message), { code });

beforeEach(() => {
  mocked.call.mockReset().mockResolvedValue({});
});

describe("answerRequest", () => {
  it("sends one answer, or a set's answers together", async () => {
    await answerRequest("s1", "r1", { answer: { selections: ["Allow"] } });
    expect(mocked.call).toHaveBeenLastCalledWith("agentSession.respondUi", {
      sessionId: "s1",
      requestId: "r1",
      answer: { selections: ["Allow"] },
    });
    await answerRequest("s1", "r2", { answer: { text: "a" }, moreAnswers: [{ text: "b" }] });
    expect(mocked.call).toHaveBeenLastCalledWith("agentSession.respondUi", {
      sessionId: "s1",
      requestId: "r2",
      answer: { text: "a" },
      moreAnswers: [{ text: "b" }],
    });
  });
});

describe("chooseModel", () => {
  it("sends the model's provider and id", async () => {
    await chooseModel("s1", { provider: "anthropic", id: "opus", name: "Opus", reasoning: true, supportsImages: true });
    expect(mocked.call).toHaveBeenCalledWith("agentSession.setModel", {
      sessionId: "s1",
      model: { provider: "anthropic", id: "opus" },
    });
  });
});

describe("chooseThinkingLevel", () => {
  it("sets the level", async () => {
    await chooseThinkingLevel("s1", "high");
    expect(mocked.call).toHaveBeenCalledWith("agentSession.setThinkingLevel", { sessionId: "s1", level: "high" });
  });

  it("says to update Yishan when an older daemon refuses the call through the relay", async () => {
    mocked.call.mockRejectedValue(rpcError(-32007, "method not available remotely: agentSession.setThinkingLevel"));
    await expect(chooseThinkingLevel("s1", "high")).rejects.toBeInstanceOf(ThinkingLevelUnavailableError);
  });

  it("passes other errors through", async () => {
    mocked.call.mockRejectedValue(rpcError(-32004, "session not found"));
    await expect(chooseThinkingLevel("s1", "high")).rejects.toThrow("session not found");
  });
});
