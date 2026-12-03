import { Alert, Box, Stack } from "@mui/material";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCheckboxRow } from "@renderer/ui/settings/SettingsCheckboxRow";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { SettingsToggleRow } from "@renderer/ui/settings/SettingsToggleRow";
import { SettingsVolumeRow } from "@renderer/ui/settings/SettingsVolumeRow";
import { SoundSelect } from "@renderer/ui/settings/SoundSelect";
import type { NotificationSoundId } from "@shared/notifications/notificationPreferences";
import { useTranslation } from "react-i18next";
import { FocusableSettingsRow } from "./FocusableSettingsRow";
import { NotificationPreviewControls } from "./NotificationPreviewControls";
import {
  EVENT_FILTER_FOCUS_IDS,
  EVENT_SOUND_FOCUS_IDS,
  NOTIFICATION_EVENT_OPTIONS,
  NOTIFICATION_SOUND_OPTIONS,
  type NotificationSettingsFocusItemId,
} from "./notificationSettingsCatalog";
import { useNotificationSettings } from "./useNotificationSettings";
import { useNotificationSettingsFocus } from "./useNotificationSettingsFocus";

type NotificationSettingsViewProps = {
  focusItemId?: NotificationSettingsFocusItemId | null;
};

/**
 * Renders the notification settings form in the settings content area.
 */
export function NotificationSettingsView({ focusItemId }: NotificationSettingsViewProps) {
  const { t } = useTranslation();
  const { draft, setVolume, save, isSaving, errorKey, previewStatus, previewNotification, soundPreview, previewSound } =
    useNotificationSettings();

  const soundSelectOptions = NOTIFICATION_SOUND_OPTIONS.map((soundOption) => ({
    value: soundOption.soundId,
    label: t(soundOption.labelKey),
  }));

  const highlightedFocusItemId = useNotificationSettingsFocus({
    focusItemId,
    isAdvancedSettingsVisible: draft.enabled,
    isSoundSettingsVisible: draft.enabled && draft.soundEnabled,
  });

  return (
    <Stack spacing={2}>
      <SettingsSectionHeader
        title={t("org.settings.notifications.title")}
        description={t("org.settings.notifications.subtitle")}
      />
      <SettingsCard>
        <FocusableSettingsRow itemId="enabled" focusedItemId={highlightedFocusItemId}>
          <SettingsToggleRow
            title={t("org.settings.notifications.enabled")}
            checked={draft.enabled}
            disabled={isSaving}
            onChange={(enabled) => void save({ enabled })}
          />
        </FocusableSettingsRow>
      </SettingsCard>
      {draft.enabled ? (
        <>
          <Box>
            <SettingsSectionHeader
              title={t("org.settings.notifications.general.title")}
              description={t("org.settings.notifications.general.hint")}
              action={
                <NotificationPreviewControls
                  status={previewStatus}
                  disabled={isSaving || soundPreview !== null}
                  onPreview={previewNotification}
                />
              }
            />
            <SettingsCard>
              <SettingsRows>
                <FocusableSettingsRow itemId="os-enabled" focusedItemId={highlightedFocusItemId}>
                  <SettingsToggleRow
                    title={t("org.settings.notifications.osEnabled")}
                    checked={draft.osEnabled}
                    disabled={isSaving}
                    onChange={(osEnabled) => void save({ osEnabled })}
                  />
                </FocusableSettingsRow>
                <FocusableSettingsRow itemId="focus-on-click" focusedItemId={highlightedFocusItemId}>
                  <SettingsToggleRow
                    title={t("org.settings.notifications.focusOnClick")}
                    checked={draft.focusOnClick}
                    disabled={isSaving}
                    onChange={(focusOnClick) => void save({ focusOnClick })}
                  />
                </FocusableSettingsRow>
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
                <FocusableSettingsRow itemId="sound-enabled" focusedItemId={highlightedFocusItemId}>
                  <SettingsToggleRow
                    title={t("org.settings.notifications.soundEnabled")}
                    checked={draft.soundEnabled}
                    disabled={isSaving}
                    onChange={(soundEnabled) => void save({ soundEnabled })}
                  />
                </FocusableSettingsRow>
                {draft.soundEnabled ? (
                  <>
                    <FocusableSettingsRow itemId="volume" focusedItemId={highlightedFocusItemId}>
                      <SettingsVolumeRow
                        title={t("org.settings.notifications.volume")}
                        valuePercent={Math.round(draft.volume * 100)}
                        disabled={isSaving}
                        onChange={(percent) => setVolume(percent / 100)}
                        onChangeCommitted={(percent) => void save({ volume: percent / 100 })}
                      />
                    </FocusableSettingsRow>
                    {NOTIFICATION_EVENT_OPTIONS.map((option) => (
                      <FocusableSettingsRow
                        key={option.type}
                        itemId={EVENT_SOUND_FOCUS_IDS[option.type]}
                        focusedItemId={highlightedFocusItemId}
                      >
                        <SettingsControlRow
                          title={t(option.labelKey)}
                          control={
                            <SoundSelect
                              value={draft.eventSounds[option.type]}
                              options={soundSelectOptions}
                              ariaLabel={`${t(option.labelKey)} ${t("org.settings.notifications.soundSelection")}`}
                              previewingValue={soundPreview?.eventType === option.type ? soundPreview.soundId : null}
                              disabled={isSaving}
                              onChange={(nextValue) => {
                                const nextSoundId = nextValue as NotificationSoundId;
                                void save({ eventSounds: { ...draft.eventSounds, [option.type]: nextSoundId } });
                                void previewSound(option.type, nextSoundId);
                              }}
                              onPreview={(nextValue) => {
                                void previewSound(option.type, nextValue as NotificationSoundId);
                              }}
                            />
                          }
                        />
                      </FocusableSettingsRow>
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
                {NOTIFICATION_EVENT_OPTIONS.map((option) => (
                  <FocusableSettingsRow
                    key={option.type}
                    itemId={EVENT_FILTER_FOCUS_IDS[option.type]}
                    focusedItemId={highlightedFocusItemId}
                  >
                    <SettingsCheckboxRow
                      title={t(option.labelKey)}
                      checked={draft.enabledEventTypes.includes(option.type)}
                      disabled={isSaving}
                      onChange={(checked) =>
                        void save({
                          enabledEventTypes: checked
                            ? [...draft.enabledEventTypes, option.type]
                            : draft.enabledEventTypes.filter((type) => type !== option.type),
                        })
                      }
                    />
                  </FocusableSettingsRow>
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
