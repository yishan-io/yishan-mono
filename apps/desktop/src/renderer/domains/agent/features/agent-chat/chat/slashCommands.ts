import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { type SlashCommand, toClaudeCommands, toSlashCommands, toSubagentMentions } from "@yishan-io/core/agentChat";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { customizeQueries } from "../../../queries/customizeQueries";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { withSideQuestionCommand } from "../side-questions/sideQuestionCommand";
import { useCanAskSideQuestions } from "../side-questions/sideQuestions";

/** A chat's slash commands: a Claude Code chat's own, else its folder's skills. */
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
    return withSideQuestions(toSlashCommands("skill", skills ?? []));
  }, [canAskSideQuestions, claudeCommands, isClaude, skills, t]);
}

/**
 * The subagents offered as `@agent-<name>` mentions: a Claude Code chat's own, else
 * the Yishan agent's enabled roles, which its main agent hands the work to. A Yishan
 * subagent's own view offers none, as a subagent does not delegate.
 */
export function useMentionSubagents(sessionId: string): SlashCommand[] {
  const scope = useQueryScope();
  const isClaude = useIsClaudeChat(sessionId);
  const isSubagent = agentSessionStore((state) => state.sessions[sessionId]?.view === "subagent");
  const claudeSubagents = agentChatStore((state) => state.sessionsByTabId[sessionId]?.agentCatalog.subagents);
  const { data: roles } = useQuery({ ...customizeQueries.roles(scope), enabled: !isClaude && !isSubagent });
  return useMemo(() => {
    if (isClaude) return toSubagentMentions(claudeSubagents ?? []);
    if (isSubagent) return [];
    return toSubagentMentions((roles?.roles ?? []).filter((role) => !role.disabled));
  }, [claudeSubagents, isClaude, isSubagent, roles]);
}

/** Whether Claude Code runs the chat. */
export function useIsClaudeChat(sessionId: string): boolean {
  return agentSessionStore((state) => state.sessions[sessionId]?.agent === "claude");
}
