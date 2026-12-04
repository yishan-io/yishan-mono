import type { AgentMessage } from "./agentChatTypes";
import { type AgentChatBilledUsage, parseAgentChatBilledUsage } from "./agentChatUsageSummary";

type AgentSubagentLifecycleEvent = "started" | "completed";

/** Structured metadata attached to hidden `pi-subagent-child` parent-session entries. */
type AgentSubagentLifecycleDetails = {
  event: AgentSubagentLifecycleEvent;
  agentId: string;
  agentName: string;
  childSessionId: string;
  /** Tool call that created this run, when present in newer lifecycle entries. */
  parentToolCallId?: string;
  title?: string;
  summary?: string;
  status?: string;
  /** Final child billing usage, present only for valid completed lifecycle entries. */
  usage?: AgentChatBilledUsage;
};

/** Parses one hidden sub-agent lifecycle message into structured details when possible. */
export function parseSubagentLifecycleMessage(message: AgentMessage): AgentSubagentLifecycleDetails | null {
  if (message.role !== "custom" || message.customType !== "pi-subagent-child") {
    return null;
  }

  const payload = parseLifecyclePayload(message.details) ?? parseLifecyclePayload(message.content);
  if (!payload) {
    return null;
  }

  const event = normalizeLifecycleEvent(payload.event);
  const agentId = normalizeRequiredText(payload.agentId);
  const agentName = normalizeRequiredText(payload.agentName);
  const childSessionId = normalizeRequiredText(payload.childSessionId);
  if (!event || !agentId || !agentName || !childSessionId) {
    return null;
  }

  return {
    event,
    agentId,
    agentName,
    childSessionId,
    parentToolCallId: normalizeOptionalText(payload.parentToolCallId),
    title: normalizeOptionalText(payload.title),
    summary: normalizeOptionalText(payload.summary),
    status: normalizeOptionalText(payload.status),
    ...(event === "completed" ? getCompletedChildUsage(payload.usage) : {}),
  };
}

function parseLifecyclePayload(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmedValue = value.trim();
  if (!trimmedValue.startsWith("{")) {
    return null;
  }

  try {
    const parsedValue = JSON.parse(trimmedValue);
    return typeof parsedValue === "object" && parsedValue !== null && !Array.isArray(parsedValue)
      ? (parsedValue as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function getCompletedChildUsage(usage: unknown): Pick<AgentSubagentLifecycleDetails, "usage"> {
  const billedUsage = parseAgentChatBilledUsage(usage);
  return billedUsage ? { usage: billedUsage } : {};
}

function normalizeLifecycleEvent(value: unknown): AgentSubagentLifecycleEvent | null {
  const normalizedValue = normalizeRequiredText(value);
  if (normalizedValue === "started" || normalizedValue === "completed") {
    return normalizedValue;
  }

  return null;
}

function normalizeRequiredText(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalizedValue = value.trim();
  return normalizedValue.length > 0 ? normalizedValue : null;
}

function normalizeOptionalText(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const normalizedValue = value.trim();
  return normalizedValue.length > 0 ? normalizedValue : undefined;
}
