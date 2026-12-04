import { Alert, Box, Stack } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCheckboxRow } from "@renderer/ui/settings/SettingsCheckboxRow";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import { SettingsVolumeRow } from "@renderer/ui/settings/SettingsVolumeRow";
import { SoundSelect } from "@renderer/ui/settings/SoundSelect";
import { NOTIFICATION_SOUND_IDS, type NotificationSoundId } from "@shared/notifications/notificationTypes";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { notificationPreference } from "../../queries/notificationPreference";
import { FocusableRow } from "./FocusableRow";
import { PreviewControls } from "./PreviewControls";
import { EVENTS, type NotificationSettingId } from "./settingsCatalog";
import { usePreviews } from "./usePreviews";

type Props = {
  focusItemId?: NotificationSettingId | null;
};

/** The notification settings page; every change is saved at once. */
export function NotificationSettingsView({ focusItemId }: Props) {
  const { t } = useTranslation();
  const settings = usePreference(notificationPreference);
  // The volume while its slider is dragged.
  const [draggedVolume, setDraggedVolume] = useState<number | null>(null);
  const volume = draggedVolume ?? settings?.volume ?? 1;
  const { errorKey, previewStatus, previewNotification, soundPreview, previewSound } = usePreviews(volume);
  if (!settings) return null;

  const save = (change: Partial<typeof settings>) => void updatePreference(notificationPreference, change);

  const soundOptions = NOTIFICATION_SOUND_IDS.map((soundId) => ({
    value: soundId,
    label: t(`org.settings.notifications.sounds.${soundId}`),
  }));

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
        <>
          <Box>
            <SettingsSectionHeader
              title={t("org.settings.notifications.general.title")}
              description={t("org.settings.notifications.general.hint")}
              action={
                <PreviewControls
                  status={previewStatus}
                  disabled={soundPreview !== null}
                  onPreview={previewNotification}
                />
              }
            />
            <SettingsCard>
              <SettingsRows>
                <FocusableRow focused={focusItemId === "os-enabled"}>
                  <SettingsToggleRow
                    title={t("org.settings.notifications.osEnabled")}
                    checked={settings.osEnabled}
                    onChange={(osEnabled) => save({ osEnabled })}
                  />
                </FocusableRow>
              </SettingsRows>
            </SettingsCard>
          </Box>
          <Box>
            <SettingsSectionHeader
              title={t("org.settings.notifications.sound.title")}
              description={t("org.settings.notifications.sound.hint")}
            />
            <SettingsCard>
              <SettingsRows>
                <FocusableRow focused={focusItemId === "sound-enabled"}>
                  <SettingsToggleRow
                    title={t("org.settings.notifications.soundEnabled")}
                    checked={settings.soundEnabled}
                    onChange={(soundEnabled) => save({ soundEnabled })}
                  />
                </FocusableRow>
                {settings.soundEnabled ? (
                  <>
                    <FocusableRow focused={focusItemId === "volume"}>
                      <SettingsVolumeRow
                        title={t("org.settings.notifications.volume")}
                        valuePercent={Math.round(volume * 100)}
                        onChange={(percent) => setDraggedVolume(percent / 100)}
                        onChangeCommitted={(percent) => {
                          setDraggedVolume(null);
                          save({ volume: percent / 100 });
                        }}
                      />
                    </FocusableRow>
                    {EVENTS.map(({ type, labelKey }) => (
                      <FocusableRow key={type} focused={focusItemId === `sound-${type}`}>
                        <SettingsControlRow
                          title={t(labelKey)}
                          control={
                            <SoundSelect
                              value={settings.eventSounds[type]}
                              options={soundOptions}
                              ariaLabel={`${t(labelKey)} ${t("org.settings.notifications.soundSelection")}`}
                              previewingValue={soundPreview?.eventType === type ? soundPreview.soundId : null}
                              onChange={(nextValue) => {
                                const nextSoundId = nextValue as NotificationSoundId;
                                save({ eventSounds: { ...settings.eventSounds, [type]: nextSoundId } });
                                void previewSound(type, nextSoundId);
                              }}
                              onPreview={(nextValue) => {
                                void previewSound(type, nextValue as NotificationSoundId);
                              }}
                            />
                          }
                        />
                      </FocusableRow>
                    ))}
                  </>
                ) : null}
              </SettingsRows>
            </SettingsCard>
          </Box>
          <Box>
            <SettingsSectionHeader
              title={t("org.settings.notifications.events.title")}
              description={t("org.settings.notifications.events.hint")}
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
        </>
      ) : null}
      {errorKey ? <Alert severity="error">{t(`org.settings.notifications.errors.${errorKey}`)}</Alert> : null}
    </Stack>
  );
}
