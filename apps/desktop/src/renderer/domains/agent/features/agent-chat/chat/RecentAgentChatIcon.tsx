import { AgentIcon } from "@renderer/ui/agent/AgentIcon";
import { YishanMark } from "@renderer/ui/agent/YishanMark";
import { useTranslation } from "react-i18next";
import type { RecentAgentChat } from "../../../queries/sessionQueries";

/** Marks a past chat with the agent that ran it. */
export function RecentAgentChatIcon({ agentKind }: { agentKind: RecentAgentChat["agentKind"] }) {
  const { t } = useTranslation();
  if (agentKind === "claude") {
    return <AgentIcon agentKind="claude" context="tabMenu" label="Claude Code" />;
  }

  return <YishanMark size={16} label={t("launch.recent.yishanAgent")} />;
}
