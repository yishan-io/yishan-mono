import {
  type SlashCommand,
  type SuggestionToken,
  expandSkillCommand,
  findSuggestionToken,
  matchSlashCommands,
} from "@yishan-io/core/agentChat";

/** What a chat's composer suggests: commands for `/` and subagents for `@`. */
export type ComposerCommands = { slashCommands: SlashCommand[]; mentions: SlashCommand[] };

/** The suggestions for the word being typed; none when it asks for nothing or nothing matches. */
export type ComposerSuggestions = { token: SuggestionToken; items: SlashCommand[] };

/** What to suggest for the word under the caret: commands after `/`, subagents after `@`. */
export function findSuggestions(text: string, caret: number, commands: ComposerCommands): ComposerSuggestions | null {
  const token = findSuggestionToken(text, caret);
  if (!token) return null;
  const items = matchSlashCommands(token.trigger === "/" ? commands.slashCommands : commands.mentions, token.query);
  return items.length > 0 ? { token, items } : null;
}

/** The text with the typed word completed to the picked suggestion, and where the caret goes. */
export function applySuggestion(
  text: string,
  token: SuggestionToken,
  picked: SlashCommand,
): { text: string; caret: number } {
  const inserted = `${picked.title} `;
  return {
    text: text.slice(0, token.start) + inserted + text.slice(token.end).replace(/^ /, ""),
    caret: token.start + inserted.length,
  };
}

/** The message as the agent takes it: Claude Code runs its own commands as typed, ys takes a skill as `/skill:<name>`. */
export function toPrompt(message: string, isClaude: boolean, commands: ComposerCommands): string {
  return isClaude ? message : expandSkillCommand(message, commands.slashCommands);
}
