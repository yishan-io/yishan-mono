import { useWorkspaces } from "@renderer/domains/workspace";
import type { SandboxDomain } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";

/** Names the chat that did something by its workspace, and a run by its automation. */
export function useOwnerName({
  ownerKind,
  title,
  workspaceId,
}: Pick<SandboxDomain, "ownerKind" | "title" | "workspaceId">): string {
  const { t } = useTranslation();
  const workspace = useWorkspaces().find(({ id }) => id === workspaceId);
  if (ownerKind === "run") return t("settings.sandbox.writes.run", { name: title });
  return workspace
    ? t("settings.sandbox.writes.chat", { workspace: workspace.name })
    : t("settings.sandbox.writes.closedChat");
}
