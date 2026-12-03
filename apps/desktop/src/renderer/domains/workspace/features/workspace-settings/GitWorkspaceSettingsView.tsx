import { Box, MenuItem, Stack, Typography } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { useBranchPrefix } from "../../hooks/useBranchPrefix";
import { type GitBranchPrefixMode, workspacePreference } from "../../queries/workspacePreference";

import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCompactTextField } from "@renderer/ui/settings/SettingsCompactTextField";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { useTranslation } from "react-i18next";
import { useProjects } from "../../queries/projectLookups";
import { workspaceStore } from "../../state/workspaceStore";

const GIT_WORKSPACE_PREFIX_SELECT_WIDTH = 200;
const GIT_WORKSPACE_CUSTOM_PREFIX_WIDTH = 140;
const PREVIEW_BRANCH_SUFFIX = "dev-123-settings-polish";

/**
 * Renders git/workspace settings for branch naming prefix configuration.
 */
export function GitWorkspaceSettingsView() {
  const { t } = useTranslation();
  const projects = useProjects();
  const selectedProjectId = workspaceStore((state) => state.activeProjectId);
  const settings = usePreference(workspacePreference);
  const prefixMode = settings?.prefixMode ?? "none";
  const previewRepo = projects.find((repo) => repo.id === selectedProjectId) ?? projects[0];
  const prefix = useBranchPrefix(previewRepo);
  const previewValue = prefix ? `${prefix}/${PREVIEW_BRANCH_SUFFIX}` : PREVIEW_BRANCH_SUFFIX;

  return (
    <Stack spacing={2} data-testid="git-workspace-settings-panel">
      <SettingsCard>
        <SettingsRows>
          <SettingsControlRow
            title={t("settings.git.workspace.prefixModeLabel")}
            control={
              <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                <SettingsCompactTextField
                  select
                  width={GIT_WORKSPACE_PREFIX_SELECT_WIDTH}
                  value={prefixMode}
                  disabled={!settings}
                  onChange={(event) =>
                    void updatePreference(workspacePreference, {
                      prefixMode: event.target.value as GitBranchPrefixMode,
                    })
                  }
                  slotProps={{
                    select: {
                      inputProps: {
                        "aria-label": t("settings.git.workspace.prefixModeLabel"),
                      },
                    },
                  }}
                >
                  <MenuItem value="none">{t("settings.git.workspace.prefix.none")}</MenuItem>
                  <MenuItem value="user">{t("settings.git.workspace.prefix.user")}</MenuItem>
                  <MenuItem value="custom">{t("settings.git.workspace.prefix.custom")}</MenuItem>
                </SettingsCompactTextField>
                {prefixMode === "custom" ? (
                  <SettingsCompactTextField
                    width={GIT_WORKSPACE_CUSTOM_PREFIX_WIDTH}
                    value={settings?.customPrefix ?? ""}
                    onChange={(event) =>
                      void updatePreference(workspacePreference, { customPrefix: event.target.value })
                    }
                    slotProps={{
                      htmlInput: {
                        "aria-label": t("settings.git.workspace.customPrefixLabel"),
                      },
                    }}
                  />
                ) : null}
              </Stack>
            }
          />
          <SettingsControlRow
            title={t("settings.git.workspace.previewLabel")}
            control={
              <Box sx={{ textAlign: "right" }}>
                <Box
                  component="span"
                  sx={{
                    display: "inline-flex",
                    alignItems: "center",
                    px: 0.75,
                    py: 0.25,
                    borderRadius: 0.75,
                    bgcolor: "action.hover",
                    maxWidth: "100%",
                    overflow: "hidden",
                  }}
                >
                  <Typography
                    noWrap
                    variant="caption"
                    sx={{
                      fontFamily: MONO_FONT_FAMILY,
                    }}
                  >
                    {previewValue}
                  </Typography>
                </Box>
              </Box>
            }
          />
        </SettingsRows>
      </SettingsCard>
    </Stack>
  );
}
