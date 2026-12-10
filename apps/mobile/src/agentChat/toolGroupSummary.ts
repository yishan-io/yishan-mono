import type { GroupSummaryItem } from "@yishan-io/core/agentChat";
import type { TFunction } from "i18next";

/** A tool group's header, with the desktop's `agentChat.toolGroup` strings: "2 files read · 1 command ran". */
export function formatToolGroupSummary(items: readonly GroupSummaryItem[], t: TFunction): string {
  return items
    .map((item) =>
      item.key === "used"
        ? t("agentChat.toolGroup.used", { count: item.count, toolName: item.toolName ?? t("agentChat.toolGroup.tool") })
        : t(`agentChat.toolGroup.${item.key}`, { count: item.count }),
    )
    .join(" · ");
}
