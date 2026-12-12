import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import {
  LEADING_COMMAND_REGEX,
  type SlashCommand,
  toClaudeCommands,
  toSlashCommands,
  toSubagentMentions,
} from "@yishan-io/core/agentChat";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { customizeQueries } from "../../../queries/customizeQueries";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { withSideQuestionCommand } from "../side-questions/sideQuestionCommand";
import { useCanAskSideQuestions } from "../side-questions/sideQuestions";

/** A chat's slash commands: a Claude Code chat's own, else its folder's skills and the subagent commands. */
export function useSlashCommands(sessionId: string): SlashCommand[] {
  const scope = useQueryScope();
  const isClaude = useIsClaudeChat(sessionId);
  const cwd = agentSessionStore((state) => state.sessions[sessionId]?.cwd ?? "");
  const { data: skills } = useQuery({
    ...customizeQueries.sessionSkills(scope, cwd),
    enabled: cwd !== "" && !isClaude,
  });
  const claudeCommands = agentChatStore((state) => state.sessionsByTabId[sessionId]?.agentCatalog.commands);

  const canAskSideQuestions = useCanAskSideQuestions(sessionId);

  const { t } = useTranslation();
  return useMemo(() => {
    const withSideQuestions = (commands: SlashCommand[]) =>
      canAskSideQuestions ? withSideQuestionCommand(commands, t("agentChat.sideQuestions.command")) : commands;
    if (isClaude) return withSideQuestions(toClaudeCommands(claudeCommands ?? []));
    return withSideQuestions([
      ...toSlashCommands("agent", [
        { name: "agent", description: t("agentChat.subagentCommands.agent") },
        { name: "agents", description: t("agentChat.subagentCommands.agents") },
      ]),
      ...toSlashCommands("skill", skills ?? []),
    ]);
  }, [canAskSideQuestions, claudeCommands, isClaude, skills, t]);
}

/** A Claude Code chat's subagents, offered as `@agent-<name>` mentions; none for the Yishan agent. */
export function useMentionSubagents(sessionId: string): SlashCommand[] {
  const subagents = agentChatStore((state) => state.sessionsByTabId[sessionId]?.agentCatalog.subagents);
  return useMemo(() => toSubagentMentions(subagents ?? []), [subagents]);
}

/** Whether Claude Code runs the chat. */
export function useIsClaudeChat(sessionId: string): boolean {
  return agentSessionStore((state) => state.sessions[sessionId]?.agent === "claude");
}

/** A Yishan agent chat's subagent command: `/agent <role> <task>` or `/agents`. */
export type SubagentCommand = { kind: "start"; role: string; prompt: string } | { kind: "list" } | { kind: "usage" };

/** Reads a subagent command from a prompt; null when the prompt is not one. */
export function parseSubagentCommand(prompt: string): SubagentCommand | null {
  const [, name, rest = ""] = LEADING_COMMAND_REGEX.exec(prompt.trim()) ?? [];
  if (name === "agents") return { kind: "list" };
  if (name !== "agent") return null;
  const [, role, task = ""] = /^(\S+)\s*([\s\S]*)$/.exec(rest.trim()) ?? [];
  return role && task.trim() ? { kind: "start", role, prompt: task.trim() } : { kind: "usage" };
}
