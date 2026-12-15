import { Button, Stack, Typography } from "@mui/material";
import { ContentDialog } from "@renderer/ui/common/ContentDialog";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { useTranslation } from "react-i18next";
import type { SandboxSettings } from "../../queries/sandboxPreference";
import { AllowedDomains } from "./AllowedDomains";
import { AllowedFolders } from "./AllowedFolders";
import { LimitsModeRow, LimitsNote } from "./LimitsModeRow";

type DialogProps = {
  settings: SandboxSettings;
  supported: boolean;
  onClose: () => void;
};

/** Edits the limits of every project that does not set its own: both modes and both lists. Saved at once. */
export function DefaultLimitsDialog({ settings, supported, onClose }: DialogProps) {
  const { t } = useTranslation();
  return (
    <ContentDialog
      open
      size="md"
      title={t("settings.agentLimits.default.title")}
      actions={
        <Button variant="contained" color="primary" onClick={onClose}>
          {t("settings.agentLimits.project.done")}
        </Button>
      }
      onClose={onClose}
    >
      <Stack spacing={2} data-testid="agent-limits-default">
        <Typography variant="caption" color="textSecondary">
          {t("settings.agentLimits.default.description")}
        </Typography>
        <Stack spacing={1}>
          <SettingsCard>
            <SettingsRows>
              <LimitsModeRow part="write" settings={settings} projectId={null} disabled={!supported} />
              <LimitsModeRow part="network" settings={settings} projectId={null} disabled={!supported} />
            </SettingsRows>
          </SettingsCard>
          <LimitsNote part="write" mode={settings.write.mode} />
          <LimitsNote part="network" mode={settings.network.mode} />
        </Stack>
        <AllowedFolders projectId={null} />
        <AllowedDomains projectId={null} />
      </Stack>
    </ContentDialog>
  );
}
