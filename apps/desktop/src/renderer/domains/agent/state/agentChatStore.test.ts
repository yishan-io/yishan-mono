// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentMessage } from "../chat/types";
import { agentChatStore } from "./agentChatStore";

const initialAgentChatStoreState = agentChatStore.getState();

afterEach(() => {
  agentChatStore.setState(initialAgentChatStoreState, true);
  vi.clearAllMocks();
});

const MAX_MESSAGES = 1000;
const MAX_SUBAGENT_CHILDREN = 20;
const MAX_PER_TAB_AGGREGATE_UTF8_BYTES = 8 * 1024 * 1024; // 8 MiB

// ── Helpers ──────────────────────────────────────────────────────────────────

function largeText(sizeBytes: number): string {
  const pattern = "Data line with varied content for realistic memory profiling. ";
  const chars: string[] = [];
  while (chars.join("").length < sizeBytes) {
    chars.push(pattern);
  }
  return chars.join("").slice(0, sizeBytes);
}

function makeMessage(id: string, contentSize?: number): AgentMessage {
  return {
    id,
    role: "assistant",
    content: contentSize ? [{ type: "text", text: largeText(contentSize) }] : [{ type: "text", text: `Message ${id}` }],
  };
}

function fillMessages(tabId: string, count: number, prefix = "fill"): void {
  for (let i = 1; i <= count; i++) {
    agentChatStore.getState().appendMessage(tabId, makeMessage(`${prefix}-${i}`));
  }
}

/** Seeds history in one O(n) pass; appendMessage is O(n) per call, so bulk loops are quadratic. */
function seedMessages(tabId: string, count: number, prefix = "fill"): void {
  agentChatStore.getState().replaceMessages(
    tabId,
    Array.from({ length: count }, (_, i) => makeMessage(`${prefix}-${i + 1}`)),
  );
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("agentChatStore", () => {
  // ─── finalizeStreamingMessage DOES enforce MAX_MESSAGES_PER_TAB ─────────────

  describe("finalizeStreamingMessage cap enforcement", () => {
    it("enforces MAX_MESSAGES_PER_TAB when finalizing a streaming message", () => {
      const tabId = "tab-finalize-no-cap";
      agentChatStore.getState().initSession(tabId, "session-finalize-no-cap");

      // Fill messages to exactly MAX_MESSAGES in one pass.
      seedMessages(tabId, MAX_MESSAGES);
      expect(agentChatStore.getState().sessionsByTabId[tabId]?.messages).toHaveLength(MAX_MESSAGES);

      // Set a streaming message and finalize it.
      agentChatStore.getState().updateStreamingMessage(tabId, {
        id: "finalized-overflow",
        role: "assistant",
        content: [{ type: "text", text: "Overflow" }],
      });
      agentChatStore.getState().finalizeStreamingMessage(tabId);

      // Cap is now enforced: oldest message trimmed, newest retained.
      const messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(MAX_MESSAGES);
      expect(messages[MAX_MESSAGES - 1]?.id).toBe("finalized-overflow");
    });

    it("deduplicates correctly and enforces the cap for new unique IDs", () => {
      const tabId = "tab-finalize-dedup";
      agentChatStore.getState().initSession(tabId, "session-finalize-dedup");

      seedMessages(tabId, MAX_MESSAGES);

      // First: finalize a message with a unique ID → cap enforced, oldest trimmed.
      agentChatStore.getState().updateStreamingMessage(tabId, {
        id: "unique-1",
        role: "assistant",
        content: [{ type: "text", text: "Unique 1" }],
      });
      agentChatStore.getState().finalizeStreamingMessage(tabId);

      let messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(MAX_MESSAGES);
      expect(messages[MAX_MESSAGES - 1]?.id).toBe("unique-1");

      // Second: finalize a message whose ID already exists → deduplication still works.
      agentChatStore.getState().updateStreamingMessage(tabId, {
        id: "fill-1", // ID no longer in messages after trimming above, but let's test a duplicate
        role: "assistant",
        content: [{ type: "text", text: "Should be deduped" }],
      });
      // Attempt to finalize with an ID that IS currently in the messages array.
      // Re-add fill-1 to test dedup: replace with an ID that exists.
      const existingId = messages[0]?.id ?? "fill-2";
      agentChatStore.getState().updateStreamingMessage(tabId, {
        id: existingId,
        role: "assistant",
        content: [{ type: "text", text: "Should be deduped" }],
      });
      agentChatStore.getState().finalizeStreamingMessage(tabId);

      messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(MAX_MESSAGES); // dedup: no growth when ID already exists

      // Third: finalize another unique ID → cap still enforced.
      agentChatStore.getState().updateStreamingMessage(tabId, {
        id: "unique-2",
        role: "assistant",
        content: [{ type: "text", text: "Unique 2" }],
      });
      agentChatStore.getState().finalizeStreamingMessage(tabId);

      messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(MAX_MESSAGES);
      expect(messages[MAX_MESSAGES - 1]?.id).toBe("unique-2");
    });
  });

  // ─── appendMessage DOES enforce MAX_MESSAGES_PER_TAB ───────────────────────

  describe("appendMessage cap enforcement", () => {
    it("trims oldest messages when exceeding MAX_MESSAGES_PER_TAB", () => {
      const tabId = "tab-append-cap";
      agentChatStore.getState().initSession(tabId, "session-append-cap");

      // Seed at the cap in one pass, then overflow with a small number of
      // appends (each append trims one oldest message).
      seedMessages(tabId, MAX_MESSAGES, "seed");
      fillMessages(tabId, 100);

      const messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(MAX_MESSAGES);
      // Oldest 100 trimmed: seed-1 through seed-100 are gone.
      expect(messages[0]?.id).toBe("seed-101");
      expect(messages[MAX_MESSAGES - 1]?.id).toBe("fill-100");
    });

    it("does not trim when exactly at MAX_MESSAGES_PER_TAB", () => {
      const tabId = "tab-append-exact";
      agentChatStore.getState().initSession(tabId, "session-append-exact");

      // One append that reaches the cap exactly must not trim anything.
      seedMessages(tabId, MAX_MESSAGES - 1, "seed");
      fillMessages(tabId, 1);

      const messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(MAX_MESSAGES);
      expect(messages[0]?.id).toBe("seed-1");
      expect(messages[MAX_MESSAGES - 1]?.id).toBe("fill-1");
    });

    it("deduplicates messages with the same ID (skips append)", () => {
      const tabId = "tab-append-dedup";
      agentChatStore.getState().initSession(tabId, "session-append-dedup");

      agentChatStore.getState().appendMessage(tabId, makeMessage("dup-1"));
      agentChatStore.getState().appendMessage(tabId, makeMessage("dup-1"));
      agentChatStore.getState().appendMessage(tabId, makeMessage("dup-2"));

      const messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(2);
      expect(messages[0]?.id).toBe("dup-1");
      expect(messages[1]?.id).toBe("dup-2");
    });

    it("retains content within budget for a single message under the count cap", () => {
      const tabId = "tab-append-large";
      agentChatStore.getState().initSession(tabId, "session-append-large");

      // 100 KiB content added directly (no normalization at store level).
      // Per-message truncation is applied at the normalization boundary, not here.
      const contentSize = 100 * 1024; // 100 KiB
      agentChatStore.getState().appendMessage(tabId, makeMessage("large-msg", contentSize));

      const messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(1);
      const content = messages[0]?.content;
      if (!Array.isArray(content)) throw new Error("expected array");
      if (content[0]?.type !== "text") throw new Error("expected text block");

      // Store does not truncate content — that's the normalization layer's job.
      expect(content[0].text.length).toBe(contentSize);
    });
  });

  // ─── replaceMessages DOES enforce MAX_MESSAGES_PER_TAB ─────────────────────

  describe("replaceMessages cap enforcement", () => {
    it("trims history messages to the newest MAX_MESSAGES_PER_TAB", () => {
      const tabId = "tab-replace-cap";
      agentChatStore.getState().initSession(tabId, "session-replace-cap");

      const historyMessages: AgentMessage[] = Array.from({ length: 1200 }, (_, i) => ({
        id: `history-msg-${i + 1}`,
        role: "assistant" as const,
        content: [{ type: "text" as const, text: `History line ${i + 1}` }],
      }));

      agentChatStore.getState().replaceMessages(tabId, historyMessages);

      const messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(MAX_MESSAGES);
      // Keeps newest 1000: history-msg-201 through history-msg-1200
      expect(messages[0]?.id).toBe("history-msg-201");
      expect(messages[MAX_MESSAGES - 1]?.id).toBe("history-msg-1200");
    });

    it("keeps all messages when history is under the cap", () => {
      const tabId = "tab-replace-under";
      agentChatStore.getState().initSession(tabId, "session-replace-under");

      const historyMessages: AgentMessage[] = Array.from({ length: 10 }, (_, i) => ({
        id: `short-history-${i + 1}`,
        role: "assistant" as const,
        content: [{ type: "text" as const, text: `Entry ${i + 1}` }],
      }));

      agentChatStore.getState().replaceMessages(tabId, historyMessages);

      const messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(10);
      expect(messages[0]?.id).toBe("short-history-1");
    });

    it("clears the streaming message after replace", () => {
      const tabId = "tab-replace-clears-streaming";
      agentChatStore.getState().initSession(tabId, "session-replace-clears-streaming");

      agentChatStore.getState().updateStreamingMessage(tabId, makeMessage("streaming"));
      expect(agentChatStore.getState().sessionsByTabId[tabId]?.streamingMessage).not.toBeNull();

      agentChatStore.getState().replaceMessages(tabId, []);
      expect(agentChatStore.getState().sessionsByTabId[tabId]?.streamingMessage).toBeNull();
    });

    it("marks hasLoadedMessages after replace", () => {
      const tabId = "tab-replace-loaded";
      agentChatStore.getState().initSession(tabId, "session-replace-loaded");

      expect(agentChatStore.getState().sessionsByTabId[tabId]?.hasLoadedMessages).toBe(false);

      agentChatStore.getState().replaceMessages(tabId, []);
      expect(agentChatStore.getState().sessionsByTabId[tabId]?.hasLoadedMessages).toBe(true);
    });

    it("retains a single oversized message via the always-keep-one rule", { timeout: 60_000 }, () => {
      const tabId = "tab-replace-oversized";
      agentChatStore.getState().initSession(tabId, "session-replace-oversized");

      const TWO_MIB = 2 * 1024 * 1024; // 2,097,152 bytes
      const hugeContent = largeText(TWO_MIB);

      const oversizedMessage: AgentMessage = {
        id: "oversized-single",
        role: "assistant",
        content: [{ type: "text", text: hugeContent }],
      };

      agentChatStore.getState().replaceMessages(tabId, [oversizedMessage]);

      const messages = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];
      expect(messages.length).toBe(1);
      expect(messages[0]?.id).toBe("oversized-single");

      const content = messages[0]?.content;
      if (!Array.isArray(content)) throw new Error("expected array");
      if (content[0]?.type !== "text") throw new Error("expected text block");

      // A single oversized message is always retained (always-keep-one rule).
      // Per-message truncation is applied at the normalization layer, not in the store.
      expect(content[0].text.length).toBe(TWO_MIB);
    });

    it("trims messages to fit within MAX_PER_TAB_AGGREGATE_UTF8_BYTES (byte budget)", { timeout: 60_000 }, () => {
      const tabId = "tab-aggregate-budget";
      agentChatStore.getState().initSession(tabId, "session-aggregate-budget");

      const MSG_BYTE_SIZE = 20 * 1024; // 20 KiB per message
      // 600 messages × 20 KiB = 12 MiB total; the 1000-message count cap does
      // not trim, so the byte budget trims 12 MiB down to the 8 MiB limit.
      const TOTAL = 600;
      const messages: AgentMessage[] = Array.from({ length: TOTAL }, (_, i) => ({
        id: `budget-msg-${i + 1}`,
        role: "assistant" as const,
        content: [{ type: "text" as const, text: largeText(MSG_BYTE_SIZE) }],
      }));

      agentChatStore.getState().replaceMessages(tabId, messages);

      const stored = agentChatStore.getState().sessionsByTabId[tabId]?.messages ?? [];

      // The byte budget trims 12 MiB of content down to the 8 MiB limit (~409 kept).
      expect(stored.length).toBeLessThan(500);
      // Total bytes should fit within the aggregate budget.
      const encoder = new TextEncoder();
      let totalBytes = 0;
      for (const msg of stored) {
        if (Array.isArray(msg.content) && msg.content[0]?.type === "text") {
          totalBytes += encoder.encode(msg.content[0].text).byteLength;
        }
      }
      expect(totalBytes).toBeLessThanOrEqual(MAX_PER_TAB_AGGREGATE_UTF8_BYTES);

      // Newest messages should be kept.
      expect(stored[stored.length - 1]?.id).toBe("budget-msg-600");
    });
  });

  // ─── updateStreamingMessage does not enforce a content budget at store level ─

  describe("updateStreamingMessage content", () => {
    it("stores large streaming content as-is (truncation is at normalization boundary, not the store)", () => {
      const tabId = "tab-stream-large";
      agentChatStore.getState().initSession(tabId, "session-stream-large");

      // 200 KiB content added directly, bypassing normalization.
      // In production use, content is truncated before reaching the store.
      const largeContent = largeText(200 * 1024); // 200 KiB
      agentChatStore.getState().updateStreamingMessage(tabId, {
        id: "large-stream",
        role: "assistant",
        content: [{ type: "text", text: largeContent }],
      });

      const streaming = agentChatStore.getState().sessionsByTabId[tabId]?.streamingMessage;
      expect(streaming).not.toBeNull();
      const content = streaming?.content;
      if (!Array.isArray(content)) throw new Error("expected array");
      if (content[0]?.type !== "text") throw new Error("expected text block");

      // By design: the store setter does not truncate; normalization does.
      expect(content[0].text.length).toBe(largeContent.length);
    });

    it("does not bound the message at the store setter level — per-message truncation is at normalization", () => {
      const tabId = "tab-stream-unbounded";
      agentChatStore.getState().initSession(tabId, "session-stream-unbounded");

      // Simulate a delta-only stream: call updateStreamingMessage repeatedly with
      // growing content. The real path is message_update → applyStreamDelta →
      // updateStreamingMessage; truncation is applied at the normalization boundary
      // (truncateMessageContent) before the store is called.
      let accumulator = "";
      const CHUNK_COUNT = 50;
      const CHUNK_BYTES = 4 * 1024; // 4 KiB per chunk

      for (let i = 0; i < CHUNK_COUNT; i++) {
        accumulator += largeText(CHUNK_BYTES);
        agentChatStore.getState().updateStreamingMessage(tabId, {
          id: "delta-stream",
          role: "assistant",
          content: [{ type: "text", text: accumulator }],
        });
      }

      const streaming = agentChatStore.getState().sessionsByTabId[tabId]?.streamingMessage;
      expect(streaming).not.toBeNull();
      const content = streaming?.content;
      if (!Array.isArray(content)) throw new Error("expected array");
      if (content[0]?.type !== "text") throw new Error("expected text block");

      // By design: store does not limit repeated delta accumulation.
      // In production, truncateMessageContent() is called before updateStreamingMessage.
      expect(content[0].text.length).toBe(CHUNK_COUNT * CHUNK_BYTES);
      expect(content[0].text.length).toBeGreaterThanOrEqual(200 * 1024);
    });
  });

  // ─── subagentCancelStates ──────────────────────────────────────────────────

  describe("subagentCancelStates", () => {
    it("stores and clears per-row cancel feedback", () => {
      const tabId = "tab-cancel-state";
      agentChatStore.getState().initSession(tabId, "session-cancel-state");

      agentChatStore.getState().setSubagentCancelState(tabId, "child-session-1", { status: "cancelling" });
      expect(agentChatStore.getState().sessionsByTabId[tabId]?.subagentCancelStates).toEqual({
        "child-session-1": { status: "cancelling" },
      });

      agentChatStore.getState().setSubagentCancelState(tabId, "child-session-1", { status: "failed" });
      expect(agentChatStore.getState().sessionsByTabId[tabId]?.subagentCancelStates).toEqual({
        "child-session-1": { status: "failed" },
      });

      agentChatStore.getState().clearSubagentCancelState(tabId, "child-session-1");
      expect(agentChatStore.getState().sessionsByTabId[tabId]?.subagentCancelStates).toEqual({});
    });

    it("defaults to an empty map on a fresh session", () => {
      const tabId = "tab-cancel-default";
      agentChatStore.getState().initSession(tabId, "session-cancel-default");

      expect(agentChatStore.getState().sessionsByTabId[tabId]?.subagentCancelStates).toEqual({});
    });

    it("is a no-op for unknown tab ids", () => {
      expect(() => {
        agentChatStore.getState().setSubagentCancelState("missing-tab", "row-1", { status: "cancelling" });
        agentChatStore.getState().clearSubagentCancelState("missing-tab", "row-1");
      }).not.toThrow();
    });
  });

  // ─── running subagent panel state ─────────────────────────────────────────

  describe("running subagent panel state", () => {
    it("lists an Agent call as preparing until its result arrives", () => {
      const tabId = "tab-background-subagent";
      agentChatStore.getState().initSession(tabId, "session-background-subagent");

      agentChatStore.getState().setSessionState(tabId, "running");
      agentChatStore.getState().appendMessage(tabId, {
        id: "assistant-agent-call",
        role: "assistant",
        content: [
          {
            type: "toolCall",
            id: "tool-background-agent",
            name: "Agent",
            arguments: { agent: "builder", prompt: "Implement the panel." },
          },
        ],
      });

      expect(agentChatStore.getState().sessionsByTabId[tabId]?.runningSubagents).toEqual([
        expect.objectContaining({ rowId: "tool-background-agent", state: "preparing" }),
      ]);

      agentChatStore.getState().appendMessage(tabId, {
        id: "background-agent-result",
        role: "toolResult",
        toolName: "Agent",
        toolCallId: "tool-background-agent",
        content: [],
      });

      expect(agentChatStore.getState().sessionsByTabId[tabId]?.runningSubagents).toEqual([]);
    });
  });

  // ─── removeSession cleanup ─────────────────────────────────────────────────

  describe("removeSession", () => {
    it("removes all session data for the given tabId", () => {
      const tabId = "tab-remove";
      agentChatStore.getState().initSession(tabId, "session-remove");
      fillMessages(tabId, 10);

      expect(agentChatStore.getState().sessionsByTabId[tabId]).toBeDefined();

      agentChatStore.getState().removeSession(tabId);

      expect(agentChatStore.getState().sessionsByTabId[tabId]).toBeUndefined();
    });

    it("is a no-op for an unknown tabId", () => {
      expect(() => {
        agentChatStore.getState().removeSession("nonexistent");
      }).not.toThrow();
    });
  });
});
