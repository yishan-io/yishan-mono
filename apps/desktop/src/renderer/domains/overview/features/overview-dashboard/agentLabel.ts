import { AGENT_SETTINGS_LABEL_KEY_BY_KIND } from "@renderer/ui/agent/agentIconPresentation";
import { isAgentKind } from "@yishan-io/core";
import type { TFunction } from "i18next";

/** The agent's display name; a kind this version does not know shows as it is stored. */
export function agentLabel(t: TFunction, agentKind: string): string {
  if (agentKind === "ys") return t("overview.modelBreakdown.yishanAgent");
  if (agentKind === "extraction") return t("overview.memory.extraction");
  return isAgentKind(agentKind) ? t(AGENT_SETTINGS_LABEL_KEY_BY_KIND[agentKind]) : agentKind;
}
