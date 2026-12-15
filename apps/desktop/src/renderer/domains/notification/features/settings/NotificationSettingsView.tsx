import { Alert, Box, Stack } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCheckboxRow } from "@renderer/ui/settings/SettingsCheckboxRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import { useTranslation } from "react-i18next";
import { notificationPreference } from "../../queries/notificationPreference";
import { FocusableRow } from "./FocusableRow";
import { PreviewControls } from "./PreviewControls";
import { EVENTS, type NotificationSettingId } from "./settingsCatalog";
import { usePreviews } from "./usePreviews";

type Props = {
  focusItemId?: NotificationSettingId | null;
};

/** The notification settings page: on or off, and which events notify. Every change is saved at once. */
export function NotificationSettingsView({ focusItemId }: Props) {
  const { t } = useTranslation();
  const settings = usePreference(notificationPreference);
  const { errorKey, previewStatus, previewNotification } = usePreviews();
  if (!settings) return null;

  const save = (change: Partial<typeof settings>) => void updatePreference(notificationPreference, change);

  return (
    <Stack spacing={2}>
      <SettingsSectionHeader
        title={t("org.settings.notifications.title")}
        description={t("org.settings.notifications.subtitle")}
      />
      <SettingsCard>
        <FocusableRow focused={focusItemId === "enabled"}>
          <SettingsToggleRow
            title={t("org.settings.notifications.enabled")}
            checked={settings.enabled}
            onChange={(enabled) => save({ enabled })}
          />
        </FocusableRow>
      </SettingsCard>
      {settings.enabled ? (
        <Box>
          <SettingsSectionHeader
            title={t("org.settings.notifications.events.title")}
            description={t("org.settings.notifications.events.hint")}
            action={<PreviewControls status={previewStatus} onPreview={previewNotification} />}
          />
          <SettingsCard>
            <SettingsRows>
              {EVENTS.map(({ type, labelKey }) => (
                <FocusableRow key={type} focused={focusItemId === `event-${type}`}>
                  <SettingsCheckboxRow
                    title={t(labelKey)}
                    checked={settings.enabledEventTypes.includes(type)}
                    onChange={(checked) =>
                      save({
                        enabledEventTypes: checked
                          ? [...settings.enabledEventTypes, type]
                          : settings.enabledEventTypes.filter((enabled) => enabled !== type),
                      })
                    }
                  />
                </FocusableRow>
              ))}
            </SettingsRows>
          </SettingsCard>
        </Box>
      ) : null}
      {errorKey ? <Alert severity="error">{t(`org.settings.notifications.errors.${errorKey}`)}</Alert> : null}
    </Stack>
  );
}
