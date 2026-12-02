import { Box, CircularProgress, IconButton, MenuItem, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { BiPlay } from "react-icons/bi";
import { SettingsCompactSelect } from "./SettingsCompactSelect";

const SETTINGS_SOUND_SELECT_LAYOUT = {
  width: 220,
  menuMaxHeight: 252,
} as const;

type Option = {
  value: string;
  label: string;
};

type Props = {
  value: string;
  options: Option[];
  ariaLabel: string;
  /** Option whose sound is playing. */
  previewingValue?: string | null;
  disabled?: boolean;
  onChange: (value: string) => void;
  onPreview: (value: string) => void;
};

/**
 * Resolves one selected value label for dropdown rendering, falling back to the raw value when missing.
 */
function resolveSelectValueLabel(value: string, options: Option[]): string {
  const matchedOption = options.find((option) => option.value === value);
  return matchedOption?.label ?? value;
}

/** Selects a sound; each menu option can play its sound. */
export function SoundSelect({ value, options, ariaLabel, previewingValue, disabled, onChange, onPreview }: Props) {
  const { t } = useTranslation();

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
      <SettingsCompactSelect
        width={SETTINGS_SOUND_SELECT_LAYOUT.width}
        value={value}
        disabled={disabled}
        MenuProps={{
          slotProps: {
            paper: {
              sx: {
                width: SETTINGS_SOUND_SELECT_LAYOUT.width,
                maxHeight: SETTINGS_SOUND_SELECT_LAYOUT.menuMaxHeight,
                overflowY: "auto",
              },
            },
          },
        }}
        renderValue={(selectedValue) => resolveSelectValueLabel(selectedValue as string, options)}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        slotProps={{
          input: {
            "aria-label": ariaLabel,
          },
        }}
      >
        {options.map((option) => {
          const isPreviewingThisOption = previewingValue === option.value;
          return (
            <MenuItem key={option.value} value={option.value}>
              <Box
                sx={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 1,
                }}
              >
                <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
                  {option.label}
                </Typography>
                <IconButton
                  disabled={disabled}
                  aria-busy={isPreviewingThisOption ? "true" : "false"}
                  aria-label={`${option.label} ${t("org.settings.notifications.preview.soundButton")}`}
                  sx={{
                    width: 22,
                    height: 22,
                    border: (theme) => `1px solid ${theme.palette.divider}`,
                    borderRadius: 1,
                    color: isPreviewingThisOption ? "primary.main" : "text.secondary",
                  }}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onPreview(option.value);
                  }}
                >
                  {isPreviewingThisOption ? <CircularProgress size={12} thickness={6} /> : <BiPlay size={14} />}
                </IconButton>
              </Box>
            </MenuItem>
          );
        })}
      </SettingsCompactSelect>
    </Box>
  );
}
