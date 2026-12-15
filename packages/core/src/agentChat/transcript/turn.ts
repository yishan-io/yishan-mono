import type { AgentContentBlock, AgentMessage } from "../messageTypes";
import type { SubagentRun } from "../subagentRun";
import { getMcpServerLabel, parseMcpToolName } from "./mcpToolName";
import { buildThinking } from "./thinking";
import { buildToolCard } from "./toolCard";
import type {
  BackgroundCommandState,
  GroupSummaryItem,
  ThinkingDisplay,
  ToolCardModel,
  ToolExecutionState,
  ToolGroup,
  TurnRow,
} from "./types";

type GroupMember = ThinkingDisplay | ToolCardModel;

/** What is known about tool calls besides the messages that made them. */
export type ToolFacts = {
  resultsByCallId: ReadonlyMap<string, AgentMessage>;
  executions: Readonly<Record<string, ToolExecutionState>>;
  runsByCallId: ReadonlyMap<string, readonly SubagentRun[]>;
  backgroundCommands: Readonly<Record<string, BackgroundCommandState>>;
};

export type TurnInput = {
  messages: readonly AgentMessage[];
  streamingMessage: AgentMessage | null;
  isWorking: boolean;
  startedAtMs: number | undefined;
  workedDurationMs: number | null;
};

/**
 * Lays out the messages of one turn. Tool calls in a row form a group, with the thinking before
 * them; the last message's closing text is the summary, which stays visible in a collapsed turn.
 */
export function buildTurn({ messages, streamingMessage, isWorking, ...timing }: TurnInput, facts: ToolFacts): TurnRow {
  const blocks: TurnRow["blocks"][number][] = [];
  let summary: TurnRow["summary"] = null;
  let run: GroupMember[] = [];
  const closeRun = () => {
    if (run.some((member) => member.kind === "card")) blocks.push(buildGroup(run));
    else blocks.push(...run.filter((member) => member.kind === "thinking"));
    run = [];
  };

  for (const message of messages) {
    const content = getBlocks(message);
    const lastCallIndex = content.map((block) => block.type).lastIndexOf("toolCall");
    const isLast = message === messages.at(-1);
    const isStreaming = message === streamingMessage;
    const summaryText = isLast ? joinText(content.slice(lastCallIndex + 1)) : "";
    const summaryThinking: ThinkingDisplay[] = [];
    // Thinking joins the group of the next call, also when text comes between them.
    let pendingThinking: ThinkingDisplay[] = [];
    content.forEach((block, index) => {
      if (block.type === "toolCall") {
        run.push(
          ...pendingThinking,
          buildToolCard({
            call: block,
            result: facts.resultsByCallId.get(block.id),
            reported: facts.executions[block.id],
            runs: facts.runsByCallId.get(block.id) ?? [],
            background: facts.backgroundCommands[block.id],
            isTurnWorking: isWorking,
          }),
        );
        pendingThinking = [];
      } else if (block.type === "thinking") {
        if (!block.thinking.trim()) return;
        const thinking = buildThinking(block, `${message.id}:${index}`, isStreaming);
        if (index < lastCallIndex) pendingThinking.push(thinking);
        else if (isLast && lastCallIndex < 0) summaryThinking.push(thinking);
        else {
          closeRun();
          run.push(thinking);
        }
      } else if (!(summaryText && index > lastCallIndex)) {
        closeRun();
        if (block.text.trim()) blocks.push({ kind: "text", text: block.text, isStreaming });
      }
    });
    if (isLast) summary = { text: summaryText || null, thinking: summaryThinking, isStreaming };
  }

  closeRun();
  return { kind: "turn", id: messages[0]?.id ?? "", blocks, summary, isWorking, ...timing };
}

function getBlocks({ content }: AgentMessage): AgentContentBlock[] {
  return typeof content === "string" ? [{ type: "text", text: content }] : content;
}

function joinText(blocks: readonly AgentContentBlock[]): string {
  return blocks
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("\n")
    .trim();
}

function buildGroup(members: readonly GroupMember[]): ToolGroup {
  const cards = members.filter((member) => member.kind === "card");
  return {
    kind: "group",
    id: cards[0]?.callId ?? "",
    members,
    summaryItems: summarizeCards(cards),
    pendingMembers: members.filter((member) => (member.kind === "thinking" ? member.isStreaming : member.isPending)),
    isLive: members.some((member) => (member.kind === "thinking" ? member.isStreaming : member.isLive)),
  };
}

const SUMMARY_KEYS: Readonly<Record<string, GroupSummaryItem["key"]>> = {
  read: "read",
  bash: "bash",
  edit: "edited",
  write: "edited",
  grep: "searched",
  find: "searched",
  ls: "listed",
};

/** Counts a group's calls by kind; an MCP server's tools count as the server's. */
function summarizeCards(cards: readonly ToolCardModel[]): GroupSummaryItem[] {
  const items = new Map<string, GroupSummaryItem>();
  for (const { toolCall } of cards) {
    const key = Object.hasOwn(SUMMARY_KEYS, toolCall.name) ? SUMMARY_KEYS[toolCall.name] : undefined;
    const mcp = parseMcpToolName(toolCall.name);
    const toolName = mcp ? getMcpServerLabel(mcp.server) : toolCall.name;
    const item = items.get(key ?? toolName);
    const count = (item?.count ?? 0) + 1;
    items.set(key ?? toolName, key ? { key, count } : { key: "used", toolName, count });
  }
  return [...items.values()];
}
