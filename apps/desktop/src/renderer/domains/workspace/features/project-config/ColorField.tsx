import { Box, IconButton, Stack, Tooltip } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { PROJECT_COLOR_PRESETS } from "@renderer/ui/project/projectIconPresets";
import { useTranslation } from "react-i18next";

type Props = {
  color: string;
  disabled: boolean;
  onChange: (color: string) => void;
};

/** Picks the project icon background from the preset colors. */
export function ColorField({ color, disabled, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <Box sx={{ width: 220 }}>
      <FormField label={t("project.config.iconColor")}>
        <Stack direction="row" spacing={1}>
          {PROJECT_COLOR_PRESETS.map((preset) => {
            const selected = color.toLowerCase() === preset.toLowerCase();
            return (
              <Tooltip key={preset} title={preset}>
                <IconButton
                  aria-label={t("project.config.selectColor", { color: preset })}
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
                  }}
                >
                  <Box
                    sx={{
                      width: 18,
                      height: 18,
                      borderRadius: "50%",
                      bgcolor: preset,
                    }}
                  />
                </IconButton>
              </Tooltip>
            );
          })}
        </Stack>
      </FormField>
    </Box>
  );
}
