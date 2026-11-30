import type { TabKindDefinition } from "@renderer/app/contracts/tabs";
import { agentChatTabKind, agentSubagentTabKind } from "@renderer/domains/agent";
import { fileTabKind, mediaTabKind } from "@renderer/domains/files";
import { diffTabKind } from "@renderer/domains/git";
import { terminalTabKind } from "@renderer/domains/terminal";

/** The tab kinds that follow Domain sessions. Browser still lives in the tab store (tab plan, step 4e). */
export const tabKinds: readonly TabKindDefinition[] = [
  terminalTabKind,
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
