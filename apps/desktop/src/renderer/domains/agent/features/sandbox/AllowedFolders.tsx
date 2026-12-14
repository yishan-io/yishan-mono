import { Box, Typography } from "@mui/material";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { AddButton } from "@renderer/ui/common/AddButton";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { LuTrash2 } from "react-icons/lu";
import { allowSandboxFolder, updateSandboxWrites } from "../../mutations/sandboxMutations";

type Props = {
  projectId: string | null;
  folders: string[];
  /** The folders of all projects, which a project also has. */
  inherited: string[];
};

/** The folders Claude Code may write besides its workspace. */
export function AllowedFolders({ projectId, folders, inherited }: Props) {
  const { t } = useTranslation();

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
      <SettingsCard>
        {folders.length + inherited.length === 0 ? (
          <EmptyListText>{t("settings.sandbox.folders.empty")}</EmptyListText>
        ) : (
          <SettingsRows>
            {inherited.map((folder) => (
              <SettingsControlRow
                key={`inherited:${folder}`}
                title={folder}
                control={
                  <Typography variant="caption" color="textSecondary">
                    {t("settings.sandbox.folders.inherited")}
                  </Typography>
                }
              />
            ))}
            {folders.map((folder) => (
              <SettingsControlRow
                key={folder}
                title={folder}
                control={
                  <TooltipIconButton
                    size="small"
                    label={t("settings.sandbox.folders.remove")}
                    onClick={() =>
                      void updateSandboxWrites(projectId, { folders: folders.filter((other) => other !== folder) })
                    }
                  >
                    <LuTrash2 size={14} />
                  </TooltipIconButton>
                }
              />
            ))}
          </SettingsRows>
        )}
      </SettingsCard>
    </Box>
  );
}
