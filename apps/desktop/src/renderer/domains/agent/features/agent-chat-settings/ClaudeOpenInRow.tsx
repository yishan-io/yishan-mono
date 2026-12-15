import { MenuItem, Select } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import type { ClaudeOpenIn } from "@yishan-io/core";
import { useTranslation } from "react-i18next";
import { claudePreference } from "../../queries/claudePreference";

/** Chooses how Claude Code opens: as a chat (mode B, the default) or in a terminal (mode A). */
export function ClaudeOpenInRow() {
  const { t } = useTranslation();
  const settings = usePreference(claudePreference);
  if (!settings) return null;

  return (
    <SettingsControlRow
      title={t("settings.agents.claudeOpenIn.label")}
      description={t("settings.agents.claudeOpenIn.description")}
      control={
        <Select
          sx={{ width: 240, maxWidth: "100%" }}
          value={settings.openIn}
          onChange={(event) => void updatePreference(claudePreference, { openIn: event.target.value as ClaudeOpenIn })}
          slotProps={{ input: { "aria-label": t("settings.agents.claudeOpenIn.label") } }}
        >
          <MenuItem value="chat">{t("settings.agents.claudeOpenIn.options.chat")}</MenuItem>
          <MenuItem value="terminal">{t("settings.agents.claudeOpenIn.options.terminal")}</MenuItem>
        </Select>
      }
    />
  );
}
