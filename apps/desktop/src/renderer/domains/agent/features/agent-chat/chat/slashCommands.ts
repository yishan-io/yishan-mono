import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { customizeQueries } from "../../../queries/customizeQueries";
import type { RichComposerSlashCommand } from "./composer/RichComposer";

const LEADING_COMMAND_REGEX = /^\/([a-zA-Z][\w-]*)(?=\s|$)([\s\S]*)$/;

/** The installed skills and agents as slash commands. */
export function useSlashCommands(): RichComposerSlashCommand[] {
  const scope = useQueryScope();
  const { data: skills } = useQuery(customizeQueries.skills(scope));
  const { data: agents } = useQuery(customizeQueries.agents(scope));

  return useMemo(() => [...toCommands("skill", skills), ...toCommands("agent", agents)], [skills, agents]);
}

function toCommands(
  category: RichComposerSlashCommand["category"],
  items: { name: string; description: string }[] = [],
): RichComposerSlashCommand[] {
  return items
    .map(({ name, description }) => ({ id: `${category}:${name}`, category, title: `/${name}`, description }))
    .sort((left, right) => left.title.localeCompare(right.title));
}

/** Turns a leading skill command into the `/skill:` form pi expands. */
export function expandSkillCommand(prompt: string, commands: RichComposerSlashCommand[]): string {
  const trimmed = prompt.trim();
  const [, name, rest = ""] = LEADING_COMMAND_REGEX.exec(trimmed) ?? [];
  if (!commands.some((command) => command.category === "skill" && command.title === `/${name}`)) {
    return trimmed;
  }

  return `/skill:${name} ${rest.trim()}`.trim();
}
