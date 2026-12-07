import { MenuItem, Select } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { type LinkTarget, linkPreference } from "../../queries/linkPreference";

const LINK_TARGET_OPTIONS: LinkTarget[] = ["built-in", "external"];

export function LinkSettingsView() {
  const { t } = useTranslation();
  const settings = usePreference(linkPreference);
  if (!settings) return null;

  return (
    <>
      <SettingsSectionHeader title={t("settings.links.title")} description={t("settings.links.description")} />
      <SettingsCard>
        <SettingsControlRow
          title={t("settings.links.targetLabel")}
          control={
            <Select
              sx={{ width: 240, maxWidth: "100%" }}
              value={settings.target}
              onChange={(event) => void updatePreference(linkPreference, { target: event.target.value as LinkTarget })}
              slotProps={{
                input: {
                  "aria-label": t("settings.links.targetLabel"),
                },
              }}
            >
              {LINK_TARGET_OPTIONS.map((option) => (
                <MenuItem key={option} value={option}>
                  {t(`settings.links.options.${option}`)}
                </MenuItem>
              ))}
            </Select>
          }
        />
      </SettingsCard>
    </>
  );
}
