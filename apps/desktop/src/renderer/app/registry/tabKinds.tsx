import type { TabKindDefinition } from "@renderer/app/contracts/tabs";
import { agentChatTabKind, agentSubagentTabKind } from "@renderer/domains/agent";
import { browserTabKind } from "@renderer/domains/browser";
import { fileTabKind, mediaTabKind } from "@renderer/domains/files";
import { diffTabKind } from "@renderer/domains/git";
import { terminalTabKind } from "@renderer/domains/terminal";
import { AgentIcon } from "@renderer/ui/agent/AgentIcon";

/** Terminal tabs running an agent CLI (the tab's icon is its agent kind) show that agent's icon. */
const terminalWithAgentIconTabKind: TabKindDefinition = {
  ...terminalTabKind,
  renderIcon: (tab) =>
    tab.icon ? <AgentIcon agentKind={tab.icon as never} context="tabMenu" /> : terminalTabKind.renderIcon?.(tab),
};

/** The tab kinds that follow Domain sessions. */
export const tabKinds: readonly TabKindDefinition[] = [
  terminalWithAgentIconTabKind,
  browserTabKind,
  agentChatTabKind,
  agentSubagentTabKind,
  fileTabKind,
  mediaTabKind,
  diffTabKind,
];

const tabKindByKind = new Map(tabKinds.map((def) => [def.kind, def]));

/** The definition of a session-following tab kind, if the kind is one. */
export function findTabKind(kind: string): TabKindDefinition | undefined {
  return tabKindByKind.get(kind);
}
