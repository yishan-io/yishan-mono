import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { customizeQueries } from "../../../queries/customizeQueries";
import { agentSessionStore } from "../../../state/agentSessionStore";
import type { SlashCommand } from "./composer/composerText";

const LEADING_COMMAND_REGEX = /^\/([a-zA-Z][\w-]*)(?=\s|$)([\s\S]*)$/;

/**
 * A chat's slash commands: for a pi chat the installed skills and agents, for a
 * Yishan agent chat the skills its folder loads and its subagent commands.
 */
export function useSlashCommands(sessionId: string): SlashCommand[] {
  const scope = useQueryScope();
  const isYs = agentSessionStore((state) => state.sessions[sessionId]?.agent === "ys");
  const cwd = agentSessionStore((state) => state.sessions[sessionId]?.cwd ?? "");
  const { data: piSkills } = useQuery({ ...customizeQueries.skills(scope), enabled: !isYs });
  const { data: agents } = useQuery({ ...customizeQueries.agents(scope), enabled: !isYs });
  const { data: ysSkills } = useQuery({ ...customizeQueries.sessionSkills(scope, cwd), enabled: isYs && cwd !== "" });

  const { t } = useTranslation();
  return useMemo(
    () =>
      isYs
        ? [
            ...toCommands("agent", [
              { name: "agent", description: t("agentChat.subagentCommands.agent") },
              { name: "agents", description: t("agentChat.subagentCommands.agents") },
            ]),
            ...toCommands("skill", ysSkills),
          ]
        : [...toCommands("skill", piSkills), ...toCommands("agent", agents)],
    [isYs, ysSkills, piSkills, agents, t],
  );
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
