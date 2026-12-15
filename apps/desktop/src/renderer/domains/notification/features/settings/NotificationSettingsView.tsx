import { Alert, Box, Checkbox, Stack } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import { useTranslation } from "react-i18next";
import { notificationPreference } from "../../queries/notificationPreference";
import { FocusableRow } from "./FocusableRow";
import { PreviewButton } from "./PreviewButton";
import { EVENTS, type NotificationSettingId } from "./settingsCatalog";
import { usePreviews } from "./usePreviews";

type Props = {
  focusItemId?: NotificationSettingId | null;
};

/** The notification settings page: on or off, and which events notify. Every change is saved at once. */
export function NotificationSettingsView({ focusItemId }: Props) {
  const { t } = useTranslation();
  const settings = usePreference(notificationPreference);
  const { errorKey, statusOf, previewNotification } = usePreviews();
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
          />
          <SettingsCard>
            <SettingsRows>
              {EVENTS.map(({ type, labelKey }) => (
                <FocusableRow key={type} focused={focusItemId === `event-${type}`}>
                  <SettingsControlRow
                    title={t(labelKey)}
                    control={
                      <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
                        <PreviewButton
                          eventLabel={t(labelKey)}
                          status={statusOf(type)}
                          onPreview={() => void previewNotification(type)}
                        />
                        <Checkbox
                          checked={settings.enabledEventTypes.includes(type)}
                          onChange={(event) =>
                            save({
                              enabledEventTypes: event.target.checked
                                ? [...settings.enabledEventTypes, type]
                                : settings.enabledEventTypes.filter((enabled) => enabled !== type),
                            })
                          }
                          slotProps={{ input: { "aria-label": t(labelKey) } }}
                        />
                      </Box>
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
