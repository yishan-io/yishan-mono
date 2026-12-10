import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { usageMonitorPreference } from "@renderer/domains/subscription-usage";
import { portsControlPreference } from "@renderer/domains/terminal";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import { useTranslation } from "react-i18next";

/** Switches for the title-bar widgets; one that is off also stops its daemon work. */
export function TitleBarSettingsView() {
  const { t } = useTranslation();
  const usageMonitor = usePreference(usageMonitorPreference);
  const portsControl = usePreference(portsControlPreference);
  if (!usageMonitor || !portsControl) return null;

  return (
    <>
      <SettingsSectionHeader
        title={t("settings.appearance.titleBar.title")}
        description={t("settings.appearance.titleBar.description")}
      />
      <SettingsCard>
        <SettingsToggleRow
          title={t("settings.appearance.titleBar.usageMonitor.label")}
          description={t("settings.appearance.titleBar.usageMonitor.description")}
          checked={usageMonitor.isEnabled}
          onChange={(isEnabled) => void updatePreference(usageMonitorPreference, { isEnabled })}
        />
        <SettingsToggleRow
          title={t("settings.appearance.titleBar.ports.label")}
          description={t("settings.appearance.titleBar.ports.description")}
          checked={portsControl.isEnabled}
          onChange={(isEnabled) => void updatePreference(portsControlPreference, { isEnabled })}
        />
      </SettingsCard>
    </>
  );
}
