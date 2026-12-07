import { Box, IconButton, Popover } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { PROJECT_ICON_OPTIONS, renderProjectIcon } from "@renderer/ui/project/projectIcons";
import { useState } from "react";
import { useTranslation } from "react-i18next";

type Props = {
  icon: string;
  disabled: boolean;
  onChange: (icon: string) => void;
};

/** Shows the project icon and opens the icon picker. */
export function IconField({ icon, disabled, onChange }: Props) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  return (
    <Box sx={{ flex: 1 }}>
      <FormField label={t("project.config.icon")}>
        <IconButton
          size="medium"
          aria-label={t("project.config.chooseIcon")}
          onClick={(event) => setAnchorEl(event.currentTarget)}
          disabled={disabled}
          sx={{
            width: 40,
            height: 40,
            border: 1,
            borderColor: "divider",
            borderRadius: 1.5,
          }}
        >
          {renderProjectIcon(icon, 18)}
        </IconButton>
        <Popover
          open={Boolean(anchorEl)}
          anchorEl={anchorEl}
          onClose={() => setAnchorEl(null)}
          anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
          transformOrigin={{ vertical: "top", horizontal: "left" }}
        >
          <Box
            sx={{
              p: 1.25,
              display: "grid",
              gridTemplateColumns: "repeat(8, minmax(0, 1fr))",
              gap: 1,
            }}
          >
            {PROJECT_ICON_OPTIONS.map((option) => {
              const selected = option.id === icon;
              return (
                <IconButton
                  key={option.id}
                  aria-label={t("project.config.chooseIconOption")}
                  onClick={() => {
                    onChange(option.id);
                    setAnchorEl(null);
                  }}
                  sx={{
                    width: 32,
                    height: 32,
                    border: 1,
                    borderColor: selected ? "primary.main" : "divider",
                    bgcolor: selected ? "action.selected" : undefined,
                  }}
                >
                  <option.Icon size={16} />
                </IconButton>
              );
            })}
          </Box>
        </Popover>
      </FormField>
    </Box>
  );
}
