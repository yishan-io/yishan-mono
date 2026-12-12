import type { SessionCommand, SessionSubagent } from "../daemon/generated";

/**
 * A suggestion that completes a token as text: a slash command (`skill`; a Yishan
 * subagent command `agent`; a Claude Code built-in `command`) or a Claude Code
 * subagent mention (`subagent`, titled `@agent-<name>`).
 */
export type SlashCommand = {
  id: string;
  category: "skill" | "agent" | "command" | "subagent";
  title: string;
  description?: string;
  argumentHint?: string;
};

/** The word under the caret that asks for suggestions: a slash command or a mention. */
export type SuggestionToken = {
  trigger: "/" | "@";
  start: number;
  end: number;
  query: string;
};

const MENTION_TOKEN_REGEX = /^@[\w./-]*$/;

/** A slash command that starts a prompt: its name, then the rest of the prompt. */
export const LEADING_COMMAND_REGEX = /^\/([a-zA-Z][\w-]*)(?=\s|$)([\s\S]*)$/;

/** Finds the suggestion token under the caret. */
export function findSuggestionToken(value: string, caretOffset: number): SuggestionToken | null {
  if (caretOffset <= 0 || caretOffset > value.length) {
    return null;
  }

  const start = value.slice(0, caretOffset).search(/\S*$/);
  const typed = value.slice(start, caretOffset);
  const query = typed.slice(1).toLowerCase();
  if (typed.startsWith("/")) {
    return { trigger: "/", start, end: caretOffset, query };
  }

  if (!MENTION_TOKEN_REGEX.test(typed)) {
    return null;
  }

  // Covers the rest of the word too, so that picking a file removes all of it.
  const tail = value.slice(caretOffset).match(/^[\w./-]*/)?.[0] ?? "";
  return { trigger: "@", start, end: caretOffset + tail.length, query };
}

/** The commands whose title contains the typed query. */
export function matchSlashCommands(commands: readonly SlashCommand[], query: string): SlashCommand[] {
  return commands.filter((command) => command.title.toLowerCase().includes(query));
}

/** Claude's custom commands and skills first, then its built-ins; each sent as typed. */
export function toClaudeCommands(commands: readonly SessionCommand[]): SlashCommand[] {
  const toCommand = ({ name, description, argumentHint, builtin }: SessionCommand): SlashCommand => ({
    id: `${builtin ? "command" : "skill"}:${name}`,
    category: builtin ? "command" : "skill",
    title: `/${name}`,
    description,
    ...(argumentHint ? { argumentHint } : {}),
  });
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

/** Named items of one category (a folder's skills, the subagent commands) as slash commands. */
export function toSlashCommands(
  category: SlashCommand["category"],
  items: readonly { name: string; description: string }[],
): SlashCommand[] {
  return items
    .map(({ name, description }) => ({ id: `${category}:${name}`, category, title: `/${name}`, description }))
    .sort(byTitle);
}

/** A Claude Code chat's subagents as `@agent-<name>` mentions. */
export function toSubagentMentions(subagents: readonly SessionSubagent[]): SlashCommand[] {
  return subagents.map(({ name, description }) => ({
    id: `subagent:${name}`,
    category: "subagent",
    title: `@agent-${name}`,
    description,
  }));
}

/** Turns a leading skill command into the `/skill:` form the Yishan agent expands. */
export function expandSkillCommand(prompt: string, commands: readonly SlashCommand[]): string {
  const trimmed = prompt.trim();
  const [, name, rest = ""] = LEADING_COMMAND_REGEX.exec(trimmed) ?? [];
  if (!commands.some((command) => command.category === "skill" && command.title === `/${name}`)) {
    return trimmed;
  }

  return `/skill:${name} ${rest.trim()}`.trim();
}

function byTitle(left: SlashCommand, right: SlashCommand): number {
  return left.title.localeCompare(right.title);
}
