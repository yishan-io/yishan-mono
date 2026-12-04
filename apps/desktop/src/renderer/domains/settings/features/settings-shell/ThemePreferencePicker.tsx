import { Box, Typography } from "@mui/material";
import {
  type AppThemePreference,
  themePreference,
  updatePreference,
  useThemePreference,
} from "@renderer/domains/preferences";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { ThemePreviewSurface } from "@renderer/ui/settings/ThemePreviewSurface";
import { THEME_CARD_LAYOUT } from "@renderer/ui/settings/themePreviewPalette";
import type { AppThemeMode } from "@renderer/ui/theme";
import { useTranslation } from "react-i18next";

type ThemeOption = {
  preference: AppThemePreference;
  label: string;
  previewMode: AppThemeMode | "system";
};

/**
 * Renders theme preference cards (light/dark/system) for settings appearance selection.
 */
export function ThemePreferencePicker() {
  const { t } = useTranslation();
  const { themePreference: selected } = useThemePreference();
  const options: ThemeOption[] = [
    { preference: "light", label: t("settings.appearance.theme.options.light"), previewMode: "light" },
    { preference: "dark", label: t("settings.appearance.theme.options.dark"), previewMode: "dark" },
    { preference: "system", label: t("settings.appearance.theme.options.system"), previewMode: "system" },
  ];

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.appearance.theme.title")}
        description={t("settings.appearance.theme.description")}
      />
      <Box
        sx={{
          mt: 2,
          display: "flex",
          alignItems: "flex-start",
          gap: 1.5,
          flexWrap: "wrap",
        }}
      >
        {options.map((option) => {
          const isSelected = selected === option.preference;

          return (
            <Box
              key={option.preference}
              component="button"
              type="button"
              aria-label={option.label}
              aria-pressed={isSelected}
              data-testid={`settings-theme-option-${option.preference}`}
              onClick={() => {
                void updatePreference(themePreference, { theme: option.preference });
              }}
              sx={{
                width: THEME_CARD_LAYOUT.width,
                border: 0,
                p: 0,
                bgcolor: "transparent",
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              <Box
                sx={{
                  p: THEME_CARD_LAYOUT.outerPadding,
                  borderRadius: 2.5,
                  border: 2,
                  borderColor: isSelected ? "primary.main" : "divider",
                  bgcolor: "background.paper",
                  boxShadow: isSelected ? (theme) => `0 0 0 1px ${theme.palette.primary.main} inset` : "none",
                }}
              >
                <ThemePreviewSurface previewMode={option.previewMode} />
              </Box>
              <Typography
                variant="body2"
                sx={{
                  mt: 0.75,
                  textAlign: "center",
                  fontWeight: isSelected ? 700 : 500,
                  color: isSelected ? "text.primary" : "text.secondary",
                }}
              >
                {option.label}
              </Typography>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
