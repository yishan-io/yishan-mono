import { Box, Switch } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { workspacePreference } from "../../queries/workspacePreference";
import { BranchPrefixRow } from "./BranchPrefixRow";

/** The workspace settings: what new workspaces get, and what happens when their checks fail. */
export function WorkspaceSettingsView() {
  const { t } = useTranslation();
  const settings = usePreference(workspacePreference);

  return (
    <Box data-testid="workspace-settings-panel">
      <SettingsSectionHeader title={t("settings.workspace.title")} description={t("settings.workspace.description")} />
      <SettingsCard>
        <SettingsRows>
          <SettingsControlRow
            title={t("settings.workspace.defaultContext.label")}
            description={t("settings.workspace.defaultContext.description")}
            control={
              <Switch
                checked={settings?.isDefaultContextEnabled ?? false}
                disabled={!settings}
                onChange={(event) =>
                  void updatePreference(workspacePreference, { isDefaultContextEnabled: event.target.checked })
                }
                slotProps={{
                  input: { "aria-label": t("settings.workspace.defaultContext.label"), role: "switch" },
                }}
              />
            }
          />
          <SettingsControlRow
            title={t("settings.workspace.autoFix.label")}
            description={t("settings.workspace.autoFix.description")}
            control={
              <Switch
                checked={settings?.isAutoFixEnabled ?? true}
                disabled={!settings}
                onChange={(event) =>
                  void updatePreference(workspacePreference, { isAutoFixEnabled: event.target.checked })
                }
                slotProps={{
                  input: { "aria-label": t("settings.workspace.autoFix.label"), role: "switch" },
                }}
              />
            }
          />
          <BranchPrefixRow />
        </SettingsRows>
      </SettingsCard>
    </Box>
  );
}
