import { MenuItem } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCompactSelect } from "@renderer/ui/settings/SettingsCompactSelect";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { type ChatWidth, chatPreference } from "../../queries/chatPreference";

/** Renders the preferred content width control for agent chat. */
export function AgentChatWidthSettingsView() {
  const { t } = useTranslation();
  const settings = usePreference(chatPreference);
  if (!settings) return null;

  return (
    <>
      <SettingsSectionHeader
        title={t("settings.appearance.agentChat.title")}
        description={t("settings.appearance.agentChat.description")}
      />
      <SettingsCard>
        <SettingsControlRow
          title={t("settings.appearance.agentChat.width.label")}
          description={t("settings.appearance.agentChat.width.description")}
          control={
            <SettingsCompactSelect
              width={240}
              value={settings.width}
              onChange={(event) => void updatePreference(chatPreference, { width: event.target.value as ChatWidth })}
              slotProps={{
                input: {
                  "aria-label": t("settings.appearance.agentChat.width.label"),
                },
              }}
            >
              <MenuItem value="fixed">{t("settings.appearance.agentChat.width.options.fixed")}</MenuItem>
              <MenuItem value="full">{t("settings.appearance.agentChat.width.options.full")}</MenuItem>
            </SettingsCompactSelect>
          }
        />
      </SettingsCard>
    </>
  );
}
