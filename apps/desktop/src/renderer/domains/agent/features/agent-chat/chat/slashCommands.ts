import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { customizeQueries } from "../../../queries/customizeQueries";
import { agentSessionStore } from "../../../state/agentSessionStore";
import type { SlashCommand } from "./composer/composerText";

const LEADING_COMMAND_REGEX = /^\/([a-zA-Z][\w-]*)(?=\s|$)([\s\S]*)$/;

/**
 * A chat's slash commands: for a pi chat the installed skills and agents, for a
 * Yishan agent chat the skills its folder loads (it has no sub-agents yet).
 */
export function useSlashCommands(sessionId: string): SlashCommand[] {
  const scope = useQueryScope();
  const isYs = agentSessionStore((state) => state.sessions[sessionId]?.agent === "ys");
  const cwd = agentSessionStore((state) => state.sessions[sessionId]?.cwd ?? "");
  const { data: piSkills } = useQuery({ ...customizeQueries.skills(scope), enabled: !isYs });
  const { data: agents } = useQuery({ ...customizeQueries.agents(scope), enabled: !isYs });
  const { data: ysSkills } = useQuery({ ...customizeQueries.sessionSkills(scope, cwd), enabled: isYs && cwd !== "" });

  return useMemo(
    () => (isYs ? toCommands("skill", ysSkills) : [...toCommands("skill", piSkills), ...toCommands("agent", agents)]),
    [isYs, ysSkills, piSkills, agents],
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

/** Turns a leading skill command into the `/skill:` form the agents expand. */
export function expandSkillCommand(prompt: string, commands: SlashCommand[]): string {
  const trimmed = prompt.trim();
  const [, name, rest = ""] = LEADING_COMMAND_REGEX.exec(trimmed) ?? [];
  if (!commands.some((command) => command.category === "skill" && command.title === `/${name}`)) {
    return trimmed;
  }

  return `/skill:${name} ${rest.trim()}`.trim();
}
