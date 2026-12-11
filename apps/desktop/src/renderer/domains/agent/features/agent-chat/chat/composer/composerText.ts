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

/** The word under the caret that asks for suggestions: a slash command or a file mention. */
export type SuggestionToken = {
  trigger: "/" | "@";
  start: number;
  end: number;
  query: string;
};

const TOKEN_REGEX = /(https?:\/\/[^\s]+|\/[a-zA-Z][\w-]*|@[\w./-]+)/g;
const MENTION_TOKEN_REGEX = /^@[\w./-]*$/;

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function escapeHtmlAttribute(value: string): string {
  return escapeHtml(value).replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function normalizeComposerText(value: string): string {
  return value.replaceAll("\u00A0", " ").replaceAll("\r\n", "\n");
}

export function renderComposerHtml(value: string, slashCommands: SlashCommand[] = []): string {
  const slashCommandCategoryByToken = new Map(
    slashCommands.map((command) => [command.title, command.category] as const),
  );
  const tokenized = value
    .split(TOKEN_REGEX)
    .map((segment) => {
      if (segment.startsWith("http://") || segment.startsWith("https://")) {
        return `<a class="composer-link" href="${escapeHtmlAttribute(segment)}" target="_blank" rel="noreferrer">${escapeHtml(segment)}</a>`;
      }
      if (segment.startsWith("/")) {
        const slashCommandCategory = slashCommandCategoryByToken.get(segment);
        const slashClassName =
          slashCommandCategory === "skill"
            ? "composer-slash composer-slash-skill"
            : slashCommandCategory === "agent"
              ? "composer-slash composer-slash-agent"
              : "composer-slash";
        return `<span class="${slashClassName}">${escapeHtml(segment)}</span>`;
      }
      if (segment.startsWith("@")) {
        return `<span class="composer-mention">${escapeHtml(segment)}</span>`;
      }
      return escapeHtml(segment);
    })
    .join("");

  return tokenized.replaceAll("\n", "<br>");
}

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
