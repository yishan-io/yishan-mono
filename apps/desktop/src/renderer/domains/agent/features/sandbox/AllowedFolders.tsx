import { Box } from "@mui/material";
import { usePreference } from "@renderer/domains/preferences";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { AddButton } from "@renderer/ui/common/AddButton";
import { SettingsEntryList } from "@renderer/ui/settings/SettingsEntryList";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { allowSandboxFolder, setSandboxFolders } from "../../mutations/sandboxMutations";
import { sandboxPreference } from "../../queries/sandboxPreference";

/** The folders agents may write besides their workspace, of one project or of all. */
export function AllowedFolders({ projectId }: { projectId: string | null }) {
  const { t } = useTranslation();
  const settings = usePreference(sandboxPreference);
  if (!settings) return null;
  const folders = (projectId ? settings.projects[projectId]?.write.folders : settings.write.folders) ?? [];

  const handleAdd = async () => {
    const folder = await getDesktopHostBridge().window.pickFolder();
    if (folder) await allowSandboxFolder(projectId, folder);
  };

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.sandbox.folders.title")}
        description={t("settings.sandbox.folders.description")}
        action={<AddButton label={t("settings.sandbox.folders.add")} onClick={() => void handleAdd()} />}
      />
      <SettingsEntryList
        entries={folders}
        inherited={projectId ? settings.write.folders : []}
        inheritedLabel={t("settings.agentLimits.fromDefault")}
        entryLabel={projectId ? t("settings.agentLimits.thisProject") : undefined}
        emptyText={t("settings.sandbox.folders.empty")}
        removeLabel={t("settings.sandbox.folders.remove")}
        onRemove={(folder) =>
          void setSandboxFolders(
            projectId,
            folders.filter((other) => other !== folder),
          )
        }
      />
    </Box>
  );
}
