import { useVisibleProjects, useWorkspaces } from "@renderer/domains/workspace";
import type { SandboxDomain } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";

/**
 * Names who did something: the project, then the chat by its workspace or the run by its automation, such as
 * "Core · Chat in Login fix".
 */
export function useOwnerName({
  ownerKind,
  title,
  workspaceId,
  projectId,
}: Pick<SandboxDomain, "ownerKind" | "title" | "workspaceId" | "projectId">): string {
  const { t } = useTranslation();
  const workspace = useWorkspaces().find(({ id }) => id === workspaceId);
  const project = useVisibleProjects().find(({ id }) => id === projectId);
  const owner =
    ownerKind === "run"
      ? t("settings.sandbox.writes.run", { name: title })
      : workspace
        ? t("settings.sandbox.writes.chat", { workspace: workspace.name })
        : t("settings.sandbox.writes.closedChat");
  return project ? `${project.name} · ${owner}` : owner;
}
