import { Box, IconButton, Popover, Stack } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useState } from "react";
import { PROJECT_ICON_OPTION_GROUPS, renderProjectIcon } from "./projectIcons";

type Props = {
  label: string;
  icon: string;
  disabled: boolean;
  onChange: (icon: string) => void;
};

/** Shows a project's or a folder's icon and opens the icon picker. */
export function IconField({ label, icon, disabled, onChange }: Props) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  return (
    <Box sx={{ flex: 1 }}>
      <FormField label={label}>
        <IconButton
          size="medium"
          aria-label={label}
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
          <Stack spacing={1.5} sx={{ p: 1.25, maxHeight: 320, overflowY: "auto" }}>
            {PROJECT_ICON_OPTION_GROUPS.map((group) => (
              <Box
                key={group[0]?.id}
                sx={{ display: "grid", gridTemplateColumns: "repeat(12, minmax(0, 1fr))", gap: 0.5 }}
              >
                {group.map((option) => {
                  const selected = option.id === icon;
                  return (
                    <IconButton
                      key={option.id}
                      aria-label={option.id}
                      aria-pressed={selected}
                      title={option.id}
                      onClick={() => {
                        onChange(option.id);
                        setAnchorEl(null);
                      }}
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: 1,
                        bgcolor: selected ? "action.selected" : undefined,
                        color: selected ? "text.primary" : "text.secondary",
                      }}
                    >
                      <option.Icon size={16} />
                    </IconButton>
                  );
                })}
              </Box>
            ))}
          </Stack>
        </Popover>
      </FormField>
    </Box>
  );
}
