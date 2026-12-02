import { MenuItem, type SelectChangeEvent } from "@mui/material";
import type { AgentChatWidth } from "@renderer/domains/preferences";
import { displaySettingsStore } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCompactSelect } from "@renderer/ui/settings/SettingsCompactSelect";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";

function isAgentChatWidth(value: string): value is AgentChatWidth {
  return value === "fixed" || value === "full";
}

function handleAgentChatWidthChange(event: SelectChangeEvent<string>) {
  const nextWidth = event.target.value;
  if (isAgentChatWidth(nextWidth)) {
    displaySettingsStore.getState().setAgentChatWidth(nextWidth);
  }
}

/** Renders the preferred content width control for agent chat. */
export function AgentChatWidthSettingsView() {
  const { t } = useTranslation();
  const agentChatWidth = displaySettingsStore((state) => state.agentChatWidth);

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
              value={agentChatWidth}
              onChange={handleAgentChatWidthChange}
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
