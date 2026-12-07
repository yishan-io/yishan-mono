import { Box, Stack, Switch, Typography } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { workspacePreference } from "../../queries/workspacePreference";
import { GitWorkspaceSettingsView } from "./GitWorkspaceSettingsView";

/** Renders workspace-level preferences and workspace creation defaults. */
export function WorkspaceSettingsView() {
  const { t } = useTranslation();
  const settings = usePreference(workspacePreference);
  const isDefaultContextEnabled = settings?.isDefaultContextEnabled ?? false;

  const defaultContextStatus = isDefaultContextEnabled
    ? t("settings.workspace.defaultContext.status.enabled")
    : t("settings.workspace.defaultContext.status.disabled");

  return (
    <Stack spacing={2} data-testid="workspace-settings-panel">
      <Box>
        <SettingsSectionHeader
          title={t("settings.workspace.title")}
          description={t("settings.workspace.description")}
        />
        <SettingsCard>
          <SettingsRows>
            <SettingsControlRow
              title={t("settings.workspace.defaultContext.label")}
              description={t("settings.workspace.defaultContext.description")}
              control={
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexShrink: 0 }}>
                  <Typography variant="caption" color="textSecondary">
                    {settings ? defaultContextStatus : t("settings.workspace.loading")}
                  </Typography>
                  <Switch
                    checked={isDefaultContextEnabled}
                    disabled={!settings}
                    onChange={(event) =>
                      void updatePreference(workspacePreference, { isDefaultContextEnabled: event.target.checked })
                    }
                    slotProps={{
                      input: {
                        "aria-label": t("settings.workspace.defaultContext.label"),
                        role: "switch",
                      },
                    }}
                  />
                </Stack>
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
          </SettingsRows>
        </SettingsCard>
      </Box>
      <GitWorkspaceSettingsView />
    </Stack>
  );
}
