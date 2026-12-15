import { Stack } from "@mui/material";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import type { SandboxSettings } from "../../queries/sandboxPreference";
import { AllowedDomains } from "./AllowedDomains";
import { AllowedFolders } from "./AllowedFolders";
import { LimitsModeRow, LimitsNote } from "./LimitsModeRow";

type Props = {
  settings: SandboxSettings;
  supported: boolean;
};

/** The limits of every project that does not set its own: both modes and both lists. */
export function DefaultLimits({ settings, supported }: Props) {
  const { t } = useTranslation();
  return (
    <Stack spacing={2} data-testid="agent-limits-default">
      <Stack spacing={1}>
        <SettingsSectionHeader
          title={t("settings.agentLimits.default.title")}
          description={t("settings.agentLimits.default.description")}
        />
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
  );
}
