import { MenuItem } from "@mui/material";
import { languagePreference, updatePreference, usePreference } from "@renderer/domains/preferences";
import { SUPPORTED_LANGUAGE_CODES, type SupportedLanguageCode } from "@renderer/i18n";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCompactSelect } from "@renderer/ui/settings/SettingsCompactSelect";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";

/** Renders the language selection. */
export function LanguageSettingsView() {
  const { t } = useTranslation();
  const settings = usePreference(languagePreference);
  if (!settings) return null;

  return (
    <>
      <SettingsSectionHeader title={t("settings.language.title")} description={t("settings.language.description")} />
      <SettingsCard>
        <SettingsControlRow
          title={t("settings.language.selectLabel")}
          control={
            <SettingsCompactSelect
              width={240}
              value={settings.language}
              onChange={(event) =>
                void updatePreference(languagePreference, { language: event.target.value as SupportedLanguageCode })
              }
              slotProps={{
                input: {
                  "aria-label": t("settings.language.selectLabel"),
                },
              }}
            >
              {SUPPORTED_LANGUAGE_CODES.map((code) => (
                <MenuItem key={code} value={code}>
                  {t(`settings.language.options.${code}`)}
                </MenuItem>
              ))}
            </SettingsCompactSelect>
          }
        />
      </SettingsCard>
    </>
  );
}
