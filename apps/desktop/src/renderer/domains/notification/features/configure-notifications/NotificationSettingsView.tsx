import { Alert, Box, Stack } from "@mui/material";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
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
import { NotificationPreviewControls, type NotificationPreviewIndicatorState } from "./NotificationPreviewControls";
import {
  EVENT_FILTER_FOCUS_IDS,
  EVENT_SOUND_FOCUS_IDS,
  NOTIFICATION_EVENT_OPTIONS,
  NOTIFICATION_SOUND_OPTIONS,
  type NotificationSettingsFocusItemId,
} from "./notificationSettingsCatalog";
import { useNotificationSettingsFocus } from "./useNotificationSettingsFocus";
import { useNotificationSettingsState } from "./useNotificationSettingsState";

type NotificationSettingsViewProps = {
  focusItemId?: NotificationSettingsFocusItemId | null;
};

/**
 * Renders the notification settings form in the settings content area.
 */
export function NotificationSettingsView({ focusItemId }: NotificationSettingsViewProps) {
  const { t } = useTranslation();
  const {
    draft,
    isLoading,
    isSaving,
    isPreviewing,
    isSoundPreviewing,
    activeSoundPreview,
    errorKey,
    previewStatus,
    previewEventType,
    shouldShowAdvancedSettings,
    shouldShowSoundSettings,
    handlePreviewNotification,
    setPreviewEventType,
    handlePreviewEventSound,
    handleTogglePreference,
    handleToggleEventType,
    handleSelectEventSound,
    handleVolumeChange,
    handleVolumeChangeCommitted,
  } = useNotificationSettingsState();

  const soundSelectOptions = NOTIFICATION_SOUND_OPTIONS.map((soundOption) => ({
    value: soundOption.soundId,
    label: t(soundOption.labelKey),
  }));

  const highlightedFocusItemId = useNotificationSettingsFocus({
    focusItemId,
    isLoading,
    isAdvancedSettingsVisible: shouldShowAdvancedSettings,
    isSoundSettingsVisible: shouldShowSoundSettings,
  });

  /**
   * Resolves one compact visual status for the preview button area.
   */
  const previewIndicatorState: NotificationPreviewIndicatorState = isPreviewing
    ? "inProgress"
    : previewStatus === "sent"
      ? "success"
      : previewStatus === "blocked" || errorKey === "preview"
        ? "failed"
        : null;

  return (
    <Stack spacing={2}>
      <SettingsSectionHeader
        title={t("org.settings.notifications.title")}
        description={t("org.settings.notifications.subtitle")}
      />
      {isLoading ? <CenteredSpinner /> : null}
      {!isLoading && draft ? (
        <SettingsCard>
          <FocusableSettingsRow itemId="enabled" focusedItemId={highlightedFocusItemId}>
            <SettingsToggleRow
              title={t("org.settings.notifications.enabled")}
              checked={draft.enabled}
              disabled={isSaving}
              onChange={(nextChecked) => handleTogglePreference("enabled", nextChecked)}
            />
          </FocusableSettingsRow>
        </SettingsCard>
      ) : null}
      {!isLoading && draft && shouldShowAdvancedSettings ? (
        <Box>
          <SettingsSectionHeader
            title={t("org.settings.notifications.general.title")}
            description={t("org.settings.notifications.general.hint")}
            action={
              <NotificationPreviewControls
                previewEventType={previewEventType}
                indicatorState={previewIndicatorState}
                disabled={isSaving || isPreviewing || isSoundPreviewing}
                onPreviewEventTypeChange={setPreviewEventType}
                onPreview={handlePreviewNotification}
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
                  onChange={(nextChecked) => handleTogglePreference("osEnabled", nextChecked)}
                />
              </FocusableSettingsRow>
              <FocusableSettingsRow itemId="focus-on-click" focusedItemId={highlightedFocusItemId}>
                <SettingsToggleRow
                  title={t("org.settings.notifications.focusOnClick")}
                  checked={draft.focusOnClick}
                  disabled={isSaving}
                  onChange={(nextChecked) => handleTogglePreference("focusOnClick", nextChecked)}
                />
              </FocusableSettingsRow>
            </SettingsRows>
          </SettingsCard>
        </Box>
      ) : null}
      {!isLoading && draft && shouldShowAdvancedSettings ? (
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
                  onChange={(nextChecked) => handleTogglePreference("soundEnabled", nextChecked)}
                />
              </FocusableSettingsRow>
              {shouldShowSoundSettings ? (
                <>
                  <FocusableSettingsRow itemId="volume" focusedItemId={highlightedFocusItemId}>
                    <SettingsVolumeRow
                      title={t("org.settings.notifications.volume")}
                      valuePercent={Math.round(draft.volume * 100)}
                      disabled={isSaving}
                      onChange={handleVolumeChange}
                      onChangeCommitted={handleVolumeChangeCommitted}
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
                            previewingValue={
                              activeSoundPreview?.eventType === option.type ? activeSoundPreview.soundId : null
                            }
                            disabled={isSaving}
                            onChange={(nextValue) => {
                              const nextSoundId = nextValue as NotificationSoundId;
                              handleSelectEventSound(option.type, nextSoundId);
                              void handlePreviewEventSound(option.type, nextSoundId);
                            }}
                            onPreview={(nextValue) => {
                              void handlePreviewEventSound(option.type, nextValue as NotificationSoundId);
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
      ) : null}
      {!isLoading && draft && shouldShowAdvancedSettings ? (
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
                    checked={(draft.enabledEventTypes ?? []).includes(option.type)}
                    disabled={isSaving}
                    onChange={(nextChecked) => handleToggleEventType(option.type, nextChecked)}
                  />
                </FocusableSettingsRow>
              ))}
            </SettingsRows>
          </SettingsCard>
        </Box>
      ) : null}
      {errorKey ? (
        <Alert severity="error">
          {t(
            `org.settings.notifications.errors.${
              errorKey === "load"
                ? "loadFailed"
                : errorKey === "save"
                  ? "saveFailed"
                  : errorKey === "preview"
                    ? "previewFailed"
                    : "previewSoundFailed"
            }`,
          )}
        </Alert>
      ) : null}
    </Stack>
  );
}
