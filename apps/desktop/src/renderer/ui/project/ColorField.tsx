import { Box, IconButton, Stack, Tooltip } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { LuBan } from "react-icons/lu";
import { PROJECT_COLOR_PRESETS } from "./projectIconPresets";

type Props = {
  label: string;
  /** The chosen preset; empty means no color. */
  color: string;
  /** Offers "no color" before the presets: the icon then shows without a background. */
  allowNone?: boolean;
  disabled: boolean;
  onChange: (color: string) => void;
};

/** Picks a project's or a folder's icon background from the preset colors. */
export function ColorField({ label, color, allowNone = false, disabled, onChange }: Props) {
  const { t } = useTranslation();
  const options = allowNone ? ["", ...PROJECT_COLOR_PRESETS] : PROJECT_COLOR_PRESETS;
  return (
    <Box sx={{ flexShrink: 0 }}>
      <FormField label={label}>
        <Stack direction="row" spacing={1}>
          {options.map((preset) => {
            const selected = color.toLowerCase() === preset.toLowerCase();
            const name = preset || t("project.config.noColor");
            return (
              <Tooltip key={preset || "none"} title={name}>
                <IconButton
                  aria-label={preset ? t("project.config.selectColor", { color: preset }) : name}
                  aria-pressed={selected}
                  disabled={disabled}
                  onClick={() => onChange(preset)}
                  sx={{
                    width: 24,
                    height: 24,
                    p: 0,
                    borderRadius: "50%",
                    overflow: "hidden",
                    border: 1,
                    borderColor: selected ? "text.primary" : "divider",
                    color: "text.secondary",
                  }}
                >
                  {preset ? (
                    <Box sx={{ width: 18, height: 18, borderRadius: "50%", bgcolor: preset }} />
                  ) : (
                    <LuBan size={16} />
                  )}
                </IconButton>
              </Tooltip>
            );
          })}
        </Stack>
      </FormField>
    </Box>
  );
}
