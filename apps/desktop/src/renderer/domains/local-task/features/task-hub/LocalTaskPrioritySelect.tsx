import { Box, FormControl, MenuItem, Select, type SelectChangeEvent } from "@mui/material";
import { LocalTaskPriorityIcon } from "@renderer/ui/task/LocalTaskPriorityIcon";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { LocalTaskPriority } from "../../localTaskTypes";

type LocalTaskPrioritySelectProps = {
  value: LocalTaskPriority;
  onChange: (priority: LocalTaskPriority) => void;
  disabled: boolean;
};

const PRIORITY_OPTIONS: LocalTaskPriority[] = ["low", "medium", "high"];
const PRIORITY_VALUE_SX = { display: "flex", alignItems: "center", gap: 0.75 };

/** Select for the priority of a new Local Task. */
export function LocalTaskPrioritySelect({ value, onChange, disabled }: LocalTaskPrioritySelectProps) {
  const { t } = useTranslation();
  const handleChange = useCallback(
    (event: SelectChangeEvent<LocalTaskPriority>) => onChange(event.target.value),
    [onChange],
  );

  return (
    <FormControl size="small">
      <Select
        value={value}
        onChange={handleChange}
        disabled={disabled}
        inputProps={{ "aria-label": t("localTask.fields.priority") }}
        renderValue={() => (
          <Box sx={PRIORITY_VALUE_SX}>
            <LocalTaskPriorityIcon priority={value} />
            {t(`localTask.priority.${value}`)}
          </Box>
        )}
      >
        {PRIORITY_OPTIONS.map((priorityOption) => (
          <MenuItem key={priorityOption} value={priorityOption}>
            <LocalTaskPriorityIcon priority={priorityOption} />
            <Box component="span" sx={{ ml: 0.75 }}>
              {t(`localTask.priority.${priorityOption}`)}
            </Box>
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
