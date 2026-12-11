import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import type { SessionCommand } from "@yishan-io/core/daemon/generated";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { customizeQueries } from "../../../queries/customizeQueries";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import type { SlashCommand } from "./composer/composerText";

const LEADING_COMMAND_REGEX = /^\/([a-zA-Z][\w-]*)(?=\s|$)([\s\S]*)$/;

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

  const { t } = useTranslation();
  return useMemo(() => {
    if (isClaude) return toClaudeCommands(claudeCommands ?? []);
    return [
      ...toCommands("agent", [
        { name: "agent", description: t("agentChat.subagentCommands.agent") },
        { name: "agents", description: t("agentChat.subagentCommands.agents") },
      ]),
      ...toCommands("skill", skills),
    ];
  }, [claudeCommands, isClaude, skills, t]);
}

/** A Claude Code chat's subagents, offered as `@agent-<name>` mentions; none for the Yishan agent. */
export function useMentionSubagents(sessionId: string): SlashCommand[] {
  const subagents = agentChatStore((state) => state.sessionsByTabId[sessionId]?.agentCatalog.subagents);
  return useMemo(
    () =>
      (subagents ?? []).map(({ name, description }) => ({
        id: `subagent:${name}`,
        category: "subagent" as const,
        title: `@agent-${name}`,
        description,
      })),
    [subagents],
  );
}

/** Whether Claude Code runs the chat. */
export function useIsClaudeChat(sessionId: string): boolean {
  return agentSessionStore((state) => state.sessions[sessionId]?.agent === "claude");
}

/** Claude's custom commands and skills first, then its built-ins; each sent as typed. */
function toClaudeCommands(commands: readonly SessionCommand[]): SlashCommand[] {
  const toCommand = ({ name, description, argumentHint, builtin }: SessionCommand): SlashCommand => ({
    id: `${builtin ? "command" : "skill"}:${name}`,
    category: builtin ? "command" : "skill",
    title: `/${name}`,
    description,
    ...(argumentHint ? { argumentHint } : {}),
  });
  const byTitle = (left: SlashCommand, right: SlashCommand) => left.title.localeCompare(right.title);
  return [
    ...commands
      .filter((command) => !command.builtin)
      .map(toCommand)
      .sort(byTitle),
    ...commands
      .filter((command) => command.builtin)
      .map(toCommand)
      .sort(byTitle),
  ];
}

function toCommands(
  category: SlashCommand["category"],
  items: { name: string; description: string }[] = [],
): SlashCommand[] {
  return items
    .map(({ name, description }) => ({ id: `${category}:${name}`, category, title: `/${name}`, description }))
    .sort((left, right) => left.title.localeCompare(right.title));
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

/** Turns a leading skill command into the `/skill:` form the agents expand. */
export function expandSkillCommand(prompt: string, commands: SlashCommand[]): string {
  const trimmed = prompt.trim();
  const [, name, rest = ""] = LEADING_COMMAND_REGEX.exec(trimmed) ?? [];
  if (!commands.some((command) => command.category === "skill" && command.title === `/${name}`)) {
    return trimmed;
  }

  return `/skill:${name} ${rest.trim()}`.trim();
}
