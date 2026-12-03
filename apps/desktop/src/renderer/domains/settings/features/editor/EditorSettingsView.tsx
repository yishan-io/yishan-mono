import { MenuItem, Stack, Switch } from "@mui/material";
import { editorPreference, updatePreference, usePreference } from "@renderer/domains/preferences";
import { CODE_THEME_FAMILIES, type CodeThemeFamilyId } from "@renderer/ui/codeThemes";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCompactSelect } from "@renderer/ui/settings/SettingsCompactSelect";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { TYPOGRAPHY_TOKENS } from "@yishan-io/design-tokens";
import { useTranslation } from "react-i18next";

const FONT_SIZE_OPTIONS: number[] = Array.from(
  { length: TYPOGRAPHY_TOKENS.editorFontSizeMaxPx - TYPOGRAPHY_TOKENS.editorFontSizeMinPx + 1 },
  (_, i) => TYPOGRAPHY_TOKENS.editorFontSizeMinPx + i,
);

/** Renders editor code display preference controls. */
export function EditorSettingsView() {
  const { t } = useTranslation();
  const settings = usePreference(editorPreference);
  if (!settings) return null;

  const save = (change: Partial<typeof settings>) => void updatePreference(editorPreference, change);

  return (
    <>
      <SettingsSectionHeader
        title={t("settings.appearance.editor.title")}
        description={t("settings.appearance.editor.description")}
      />
      <SettingsCard>
        <SettingsControlRow
          title={t("settings.appearance.editor.theme.label")}
          description={t("settings.appearance.editor.theme.description")}
          control={
            <SettingsCompactSelect
              width={240}
              value={settings.codeTheme}
              onChange={(event) => {
                save({ codeTheme: event.target.value as CodeThemeFamilyId });
              }}
              slotProps={{
                input: {
                  "aria-label": t("settings.appearance.editor.theme.label"),
                },
              }}
            >
              {CODE_THEME_FAMILIES.map((family) => (
                <MenuItem key={family.id} value={family.id}>
                  {family.label}
                </MenuItem>
              ))}
            </SettingsCompactSelect>
          }
        />
        <SettingsControlRow
          title={t("settings.appearance.editor.fontSize.label")}
          description={t("settings.appearance.editor.fontSize.description")}
          control={
            <SettingsCompactSelect
              width={240}
              value={String(settings.fontSize)}
              onChange={(event) => {
                save({ fontSize: Number(event.target.value) });
              }}
              slotProps={{
                input: {
                  "aria-label": t("settings.appearance.editor.fontSize.label"),
                },
              }}
            >
              {FONT_SIZE_OPTIONS.map((size) => (
                <MenuItem key={size} value={String(size)}>
                  {size}
                </MenuItem>
              ))}
            </SettingsCompactSelect>
          }
        />
        <SettingsControlRow
          title={t("settings.appearance.editor.wordWrap.label")}
          description={t("settings.appearance.editor.wordWrap.description")}
          control={
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexShrink: 0 }}>
              <Switch
                checked={settings.wordWrap}
                onChange={(event) => {
                  save({ wordWrap: event.target.checked });
                }}
                slotProps={{
                  input: {
                    "aria-label": t("settings.appearance.editor.wordWrap.label"),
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
