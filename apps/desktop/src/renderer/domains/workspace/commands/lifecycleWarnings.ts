import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import type { WorkspaceLifecycleScriptWarning } from "@shared/contracts/daemonEvents";
import { scriptOutputStore } from "../features/script-output/scriptOutputStore";

/** Shows one toast per failed setup or post script of a workspace. */
export function notifyLifecycleScriptWarnings(
  workspaceName: string,
  warnings: WorkspaceLifecycleScriptWarning[] = [],
): void {
  const name = workspaceName.trim() || "Workspace";

  for (const warning of warnings) {
    showToast({
      severity: "warning",
      title: i18n.t(warning.scriptKind === "setup" ? "workspace.notice.setupFailed" : "workspace.notice.postFailed"),
      message: `${name}: ${warning.message}`,
      action: {
        label: i18n.t("workspace.notice.viewOutput"),
        onClick: () => scriptOutputStore.getState().open({ workspaceName: name, warning }),
      },
    });
  }
}
