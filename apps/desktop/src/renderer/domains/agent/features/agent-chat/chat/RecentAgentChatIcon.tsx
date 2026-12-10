import { AgentIcon } from "@renderer/ui/agent/AgentIcon";
import { useTranslation } from "react-i18next";
import { LuSparkles } from "react-icons/lu";
import type { RecentAgentChat } from "../../../queries/sessionQueries";

/** Marks a past chat with the agent that ran it. */
export function RecentAgentChatIcon({ agentKind }: { agentKind: RecentAgentChat["agentKind"] }) {
  const { t } = useTranslation();
  if (agentKind === "claude") {
    return <AgentIcon agentKind="claude" context="tabMenu" label="Claude Code" />;
  }

  return <LuSparkles size={16} aria-label={t("launch.recent.yishanAgent")} role="img" style={{ flexShrink: 0 }} />;
}
