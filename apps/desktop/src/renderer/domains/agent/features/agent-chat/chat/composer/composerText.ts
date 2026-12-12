import type { SlashCommand } from "@yishan-io/core/agentChat";

const TOKEN_REGEX = /(https?:\/\/[^\s]+|\/[a-zA-Z][\w-]*|@[\w./-]+)/g;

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
