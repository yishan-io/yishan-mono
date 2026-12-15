import { MenuItem, Select } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { type ChatWidth, chatPreference } from "../../queries/chatPreference";
import { ClaudeOpenInRow } from "./ClaudeOpenInRow";

/** The agent chat settings: how wide chats are and how Claude Code opens. */
export function AgentChatSettingsView() {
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
        <SettingsRows>
          <SettingsControlRow
            title={t("settings.appearance.agentChat.width.label")}
            description={t("settings.appearance.agentChat.width.description")}
            control={
              <Select
                sx={{ width: 240, maxWidth: "100%" }}
                value={settings.width}
                onChange={(event) => void updatePreference(chatPreference, { width: event.target.value as ChatWidth })}
                slotProps={{ input: { "aria-label": t("settings.appearance.agentChat.width.label") } }}
              >
                <MenuItem value="fixed">{t("settings.appearance.agentChat.width.options.fixed")}</MenuItem>
                <MenuItem value="full">{t("settings.appearance.agentChat.width.options.full")}</MenuItem>
              </Select>
            }
          />
          <ClaudeOpenInRow />
        </SettingsRows>
      </SettingsCard>
    </>
  );
}
