import { isRecord } from "@yishan-io/core/agentChat";

/** The line of a WebSearch result that holds its links: Links: [{"title": ..., "url": ...}, ...] */
const LINKS_LINE = /^Links: (\[.*\])[ \t]*$/gm;

/** What Claude Code adds around the result: the query again, and a note to the model. */
const MODEL_TEXT = /^(Web search results for query: .*|REMINDER: You MUST include the sources.*)$/gm;

/** A Claude Code WebSearch result as markdown: its links as a list, then the text that came with them. */
export function formatWebSearchOutput(text: string): string {
  const shown = text.replace(LINKS_LINE, (line, json: string) => formatLinks(json) ?? line).replace(MODEL_TEXT, "");
  return shown.trim() || text;
}

/** The links as a markdown list; null when the JSON is not a list of them. */
function formatLinks(json: string): string | null {
  let links: unknown;
  try {
    links = JSON.parse(json);
  } catch {
    return null;
  }

  if (!Array.isArray(links)) return null;
  return links
    .flatMap((link: unknown) => {
      if (!isRecord(link) || typeof link.url !== "string") return [];
      const title = typeof link.title === "string" && link.title.trim() ? link.title : link.url;
      const label = title.replace(/\s+/g, " ").replace(/[\\`*_[\]<>#]/g, "\\$&");
      return [/^https?:\/\/[^\s<>]+$/.test(link.url) ? `- [${label}](<${link.url}>)` : `- ${label}`];
    })
    .join("\n");
}
