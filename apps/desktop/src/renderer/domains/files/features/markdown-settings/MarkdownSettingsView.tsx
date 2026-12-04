import { MenuItem, Stack, Switch } from "@mui/material";
import { updatePreference, usePreference } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCompactSelect } from "@renderer/ui/settings/SettingsCompactSelect";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import {
  type MarkdownFontSize,
  type MarkdownTheme,
  type MarkdownWidth,
  markdownPreference,
} from "../../queries/markdownPreference";

/** Renders markdown editor preference controls. */
export function MarkdownSettingsView() {
  const { t } = useTranslation();
  const settings = usePreference(markdownPreference);
  if (!settings) return null;

  const save = (change: Partial<typeof settings>) => void updatePreference(markdownPreference, change);

  return (
    <>
      <SettingsSectionHeader
        title={t("settings.appearance.markdown.title")}
        description={t("settings.appearance.markdown.description")}
      />
      <SettingsCard>
        <SettingsControlRow
          title={t("settings.appearance.markdown.theme.label")}
          description={t("settings.appearance.markdown.theme.description")}
          control={
            <SettingsCompactSelect
              width={240}
              value={settings.theme}
              onChange={(event) => {
                save({ theme: event.target.value as MarkdownTheme });
              }}
              slotProps={{
                input: {
                  "aria-label": t("settings.appearance.markdown.theme.label"),
                },
              }}
            >
              <MenuItem value="inherit">{t("settings.appearance.markdown.theme.options.inherit")}</MenuItem>
              <MenuItem value="light">{t("settings.appearance.markdown.theme.options.light")}</MenuItem>
              <MenuItem value="dark">{t("settings.appearance.markdown.theme.options.dark")}</MenuItem>
            </SettingsCompactSelect>
          }
        />
        <SettingsControlRow
          title={t("settings.appearance.markdown.previewFontSize.label")}
          description={t("settings.appearance.markdown.previewFontSize.description")}
          control={
            <SettingsCompactSelect
              width={240}
              value={settings.fontSize}
              onChange={(event) => {
                save({ fontSize: event.target.value as MarkdownFontSize });
              }}
              slotProps={{
                input: {
                  "aria-label": t("settings.appearance.markdown.previewFontSize.label"),
                },
              }}
            >
              <MenuItem value="small">{t("settings.appearance.markdown.previewFontSize.options.small")}</MenuItem>
              <MenuItem value="medium">{t("settings.appearance.markdown.previewFontSize.options.medium")}</MenuItem>
              <MenuItem value="large">{t("settings.appearance.markdown.previewFontSize.options.large")}</MenuItem>
            </SettingsCompactSelect>
          }
        />
        <SettingsControlRow
          title={t("settings.appearance.markdown.previewWidth.label")}
          description={t("settings.appearance.markdown.previewWidth.description")}
          control={
            <SettingsCompactSelect
              width={240}
              value={settings.width}
              onChange={(event) => {
                save({ width: event.target.value as MarkdownWidth });
              }}
              slotProps={{
                input: {
                  "aria-label": t("settings.appearance.markdown.previewWidth.label"),
                },
              }}
            >
              <MenuItem value="readable">{t("settings.appearance.markdown.previewWidth.options.readable")}</MenuItem>
              <MenuItem value="full">{t("settings.appearance.markdown.previewWidth.options.full")}</MenuItem>
            </SettingsCompactSelect>
          }
        />
        <SettingsControlRow
          title={t("settings.appearance.markdown.outlineVisible.label")}
          description={t("settings.appearance.markdown.outlineVisible.description")}
          control={
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexShrink: 0 }}>
              <Switch
                checked={settings.isOutlineVisible}
                onChange={(event) => {
                  save({ isOutlineVisible: event.target.checked });
                }}
                slotProps={{
                  input: {
                    "aria-label": t("settings.appearance.markdown.outlineVisible.label"),
                    role: "switch",
                  },
                }}
              />
            </Stack>
          }
        />
      </SettingsCard>
    </>
  );
}
