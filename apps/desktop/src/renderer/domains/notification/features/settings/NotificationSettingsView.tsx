import { Alert, Box, Stack } from "@mui/material";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCheckboxRow } from "@renderer/ui/settings/SettingsCheckboxRow";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import { SettingsVolumeRow } from "@renderer/ui/settings/SettingsVolumeRow";
import { SoundSelect } from "@renderer/ui/settings/SoundSelect";
import {
  type NotificationSoundId,
  SUPPORTED_NOTIFICATION_SOUND_IDS,
} from "@shared/notifications/notificationPreferences";
import { useTranslation } from "react-i18next";
import { FocusableRow } from "./FocusableRow";
import { PreviewControls } from "./PreviewControls";
import { EVENTS, type NotificationSettingId } from "./settingsCatalog";
import { useSettings } from "./useSettings";

type Props = {
  focusItemId?: NotificationSettingId | null;
};

/** The notification settings page. */
export function NotificationSettingsView({ focusItemId }: Props) {
  const { t } = useTranslation();
  const { draft, setVolume, save, isSaving, errorKey, previewStatus, previewNotification, soundPreview, previewSound } =
    useSettings();

  const soundOptions = SUPPORTED_NOTIFICATION_SOUND_IDS.map((soundId) => ({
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
            checked={draft.enabled}
            disabled={isSaving}
            onChange={(enabled) => void save({ enabled })}
          />
        </FocusableRow>
      </SettingsCard>
      {draft.enabled ? (
        <>
          <Box>
            <SettingsSectionHeader
              title={t("org.settings.notifications.general.title")}
              description={t("org.settings.notifications.general.hint")}
              action={
                <PreviewControls
                  status={previewStatus}
                  disabled={isSaving || soundPreview !== null}
                  onPreview={previewNotification}
                />
              }
            />
            <SettingsCard>
              <SettingsRows>
                <FocusableRow focused={focusItemId === "os-enabled"}>
                  <SettingsToggleRow
                    title={t("org.settings.notifications.osEnabled")}
                    checked={draft.osEnabled}
                    disabled={isSaving}
                    onChange={(osEnabled) => void save({ osEnabled })}
                  />
                </FocusableRow>
                <FocusableRow focused={focusItemId === "focus-on-click"}>
                  <SettingsToggleRow
                    title={t("org.settings.notifications.focusOnClick")}
                    checked={draft.focusOnClick}
                    disabled={isSaving}
                    onChange={(focusOnClick) => void save({ focusOnClick })}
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
                    checked={draft.soundEnabled}
                    disabled={isSaving}
                    onChange={(soundEnabled) => void save({ soundEnabled })}
                  />
                </FocusableRow>
                {draft.soundEnabled ? (
                  <>
                    <FocusableRow focused={focusItemId === "volume"}>
                      <SettingsVolumeRow
                        title={t("org.settings.notifications.volume")}
                        valuePercent={Math.round(draft.volume * 100)}
                        disabled={isSaving}
                        onChange={(percent) => setVolume(percent / 100)}
                        onChangeCommitted={(percent) => void save({ volume: percent / 100 })}
                      />
                    </FocusableRow>
                    {EVENTS.map(({ type, labelKey }) => (
                      <FocusableRow key={type} focused={focusItemId === `sound-${type}`}>
                        <SettingsControlRow
                          title={t(labelKey)}
                          control={
                            <SoundSelect
                              value={draft.eventSounds[type]}
                              options={soundOptions}
                              ariaLabel={`${t(labelKey)} ${t("org.settings.notifications.soundSelection")}`}
                              previewingValue={soundPreview?.eventType === type ? soundPreview.soundId : null}
                              disabled={isSaving}
                              onChange={(nextValue) => {
                                const nextSoundId = nextValue as NotificationSoundId;
                                void save({ eventSounds: { ...draft.eventSounds, [type]: nextSoundId } });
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
                      checked={draft.enabledEventTypes.includes(type)}
                      disabled={isSaving}
                      onChange={(checked) =>
                        void save({
                          enabledEventTypes: checked
                            ? [...draft.enabledEventTypes, type]
                            : draft.enabledEventTypes.filter((enabled) => enabled !== type),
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
