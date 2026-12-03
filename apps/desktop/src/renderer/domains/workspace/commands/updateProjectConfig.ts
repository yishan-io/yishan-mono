import { i18n } from "@renderer/i18n";
import { daemonClient } from "@renderer/transport/daemon";
import type { ProjectUpdateParams } from "@shared/contracts/generated/daemon";
import { updateCachedProjects } from "../queries/workspaceCache";
import { trackSessionScope } from "./sessionScope";

/** Saves project config on the daemon, which also moves a changed path and updates the context links. */
export async function updateProjectConfig(
  projectId: string,
  config: Omit<ProjectUpdateParams, "organizationId" | "projectId" | "hidden">,
): Promise<void> {
  const scope = trackSessionScope();
  try {
    const { organizationId } = scope;
    if (!organizationId) throw new Error(i18n.t("project.notice.noOrganization"));
    const updated = await daemonClient.call("project.update", { organizationId, projectId, ...config });
    if (!scope.isCurrent()) return;

    updateCachedProjects((draft) => {
      const index = draft.findIndex((project) => project.id === projectId);
      if (index >= 0) draft[index] = updated;
    });
  } finally {
    scope.dispose();
  }
}
