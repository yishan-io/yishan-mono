import { describe, expect, it } from "vitest";
import type { AgentMessage, AgentModel, AgentSessionStats } from "./types";
import { buildAgentChatUsageSummary, getAgentChatBilledTokenTotal, sumAgentChatBilledUsage } from "./usageSummary";

function buildModel(contextWindow?: number): AgentModel {
  return {
    id: "openai/gpt-5",
    provider: "OpenAI",
    name: "gpt-5",
    contextWindow,
  };
}

function buildAssistantMessage(input: { totalTokens: number; costTotal: number }): AgentMessage {
  return {
    id: `assistant-${input.totalTokens}`,
    role: "assistant",
    content: [{ type: "text", text: "done" }],
    usage: {
      input: input.totalTokens,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total: input.totalTokens,
      totalTokens: input.totalTokens,
      cost: {
        total: input.costTotal,
      },
    },
    stopReason: "stop",
  } as AgentMessage;
}

function legacyAssistant(usage: Record<string, unknown>): AgentMessage {
  return {
    id: "assistant-legacy",
    role: "assistant",
    content: [{ type: "text", text: "done" }],
    usage,
    stopReason: "stop",
  } as AgentMessage;
}

describe("buildAgentChatUsageSummary", () => {
  it.each<{ name: string; messages: AgentMessage[]; contextWindow: number; expected: Record<string, number> }>([
    {
      name: "a fresh session reports zero usage",
      messages: [],
      contextWindow: 128_000,
      expected: { contextTokens: 0, contextPercent: 0, totalCostUsd: 0 },
    },
    {
      name: "the latest assistant context tokens are used",
      messages: [
        buildAssistantMessage({ totalTokens: 40, costTotal: 0.1 }),
        buildAssistantMessage({ totalTokens: 90, costTotal: 0.2 }),
      ],
      contextWindow: 100,
      expected: { contextTokens: 90, contextPercent: 90 },
    },
    {
      name: "context percentages keep at most one decimal place",
      messages: [buildAssistantMessage({ totalTokens: 1, costTotal: 0.25 })],
      contextWindow: 64,
      expected: { contextPercent: 1.6 },
    },
    {
      name: "an estimated token tail is added after the latest assistant usage snapshot",
      messages: [
        buildAssistantMessage({ totalTokens: 80, costTotal: 0.25 }),
        { id: "user-1", role: "user", content: "12345678" } as AgentMessage,
      ],
      contextWindow: 100,
      expected: { contextTokens: 82 },
    },
    {
      name: "assistant thinking text is ignored in fallback estimation",
      messages: [
        {
          id: "assistant-thinking",
          role: "assistant",
          content: [{ type: "thinking", thinking: "12345678" }],
          stopReason: "stop",
        } as AgentMessage,
      ],
      contextWindow: 100,
      expected: { contextTokens: 0 },
    },
    {
      name: "legacy usage.total is used when totalTokens is unavailable",
      messages: [
        legacyAssistant({ input: 80, output: 20, cacheRead: 0, cacheWrite: 0, total: 100, cost: { total: 0.25 } }),
      ],
      contextWindow: 100,
      expected: { contextPercent: 100 },
    },
    {
      name: "context is fully char-estimated when no assistant usage exists yet",
      messages: [
        {
          id: "assistant-streaming",
          role: "assistant",
          content: [{ type: "text", text: "a".repeat(800) }],
        } as AgentMessage,
      ],
      contextWindow: 128_000,
      expected: { contextTokens: 200 },
    },
    {
      name: "the cache rate is derived from input + cache-read tokens",
      messages: [
        legacyAssistant({ input: 100, output: 0, cacheRead: 300, cacheWrite: 0, total: 400, cost: { total: 0 } }),
      ],
      contextWindow: 128_000,
      expected: { cacheRatePercent: 75 },
    },
  ])("$name", ({ messages, contextWindow, expected }) => {
    expect(buildAgentChatUsageSummary(messages, buildModel(contextWindow))).toMatchObject(expected);
  });

  it("sums session cost across assistant messages", () => {
    const messages = [
      buildAssistantMessage({ totalTokens: 40, costTotal: 0.1 }),
      buildAssistantMessage({ totalTokens: 90, costTotal: 0.2 }),
    ];

    expect(buildAgentChatUsageSummary(messages, buildModel(100))?.totalCostUsd).toBeCloseTo(0.3, 5);
  });

  it("returns null when the current model does not expose a context window", () => {
    expect(buildAgentChatUsageSummary([], buildModel())).toBeNull();
  });

  it("grows the ctx estimate from a streaming assistant message on top of the last usage", () => {
    const messages: AgentMessage[] = [
      buildAssistantMessage({ totalTokens: 80, costTotal: 0.25 }),
      {
        id: "user-1",
        role: "user",
        content: "12345678",
      },
    ] as AgentMessage[];
    const streamingMessage = {
      id: "assistant-streaming",
      role: "assistant",
      content: [{ type: "text", text: "a".repeat(800) }],
    } as AgentMessage;

    // 80 (last usage) + 2 (user tail) + 200 (800 chars / 4) = 282.
    expect(buildAgentChatUsageSummary([...messages, streamingMessage], buildModel(128_000))?.contextTokens).toBe(282);

    const longerStreamingMessage = {
      id: "assistant-streaming",
      role: "assistant",
      content: [{ type: "text", text: "a".repeat(1600) }],
    } as AgentMessage;

    // 80 + 2 + 400 = 482.
    expect(buildAgentChatUsageSummary([...messages, longerStreamingMessage], buildModel(128_000))?.contextTokens).toBe(
      482,
    );
  });

  it("uses four billing fields for session totals when totalTokens is only a context snapshot", () => {
    const billedAssistantMessage = {
      id: "assistant-billed-total",
      role: "assistant",
      content: [{ type: "text", text: "done" }],
      usage: {
        input: 10,
        output: 20,
        cacheRead: 30,
        cacheWrite: 40,
        totalTokens: 999,
        total: 999,
        cost: { total: 0.5 },
      },
      stopReason: "stop",
    } satisfies AgentMessage;
    const messages: AgentMessage[] = [billedAssistantMessage];

    expect(getAgentChatBilledTokenTotal({ input: 10, output: 20, cacheRead: 30, cacheWrite: 40 })).toBe(100);
    expect(
      sumAgentChatBilledUsage([
        { input: 10, output: 20, cacheRead: 30, cacheWrite: 40, cost: 0.5 },
        { input: 1, output: 2, cacheRead: 3, cacheWrite: 4, cost: 0.1 },
      ]),
    ).toEqual({ input: 11, output: 22, cacheRead: 33, cacheWrite: 44, cost: 0.6 });
    expect(buildAgentChatUsageSummary(messages, buildModel(1_000))?.totalSessionTokens).toBe(100);
    expect(buildAgentChatUsageSummary(messages, buildModel(1_000))?.contextTokens).toBe(999);
  });
});
