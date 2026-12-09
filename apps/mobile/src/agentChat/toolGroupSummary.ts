import type { GroupSummaryItem } from "@yishan-io/core/agentChat";

/** The words of each summary item, one and many, as the desktop's `agentChat.toolGroup` strings. */
const LABELS: Record<Exclude<GroupSummaryItem["key"], "used">, [string, string]> = {
  read: ["file read", "files read"],
  bash: ["command ran", "commands ran"],
  edited: ["file edited", "files edited"],
  searched: ["file searched", "files searched"],
  listed: ["directory listed", "directories listed"],
};

/** A tool group's header: "2 files read · 1 command ran · 3 github calls". */
export function formatToolGroupSummary(items: readonly GroupSummaryItem[]): string {
  return items
    .map((item) => {
      if (item.key === "used") return `${item.count} ${item.toolName ?? "tool"} ${item.count === 1 ? "call" : "calls"}`;
      const [one, many] = LABELS[item.key];
      return `${item.count} ${item.count === 1 ? one : many}`;
    })
    .join(" · ");
}
