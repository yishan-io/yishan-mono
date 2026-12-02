import { Box, FormControl, MenuItem, Select, type SelectChangeEvent } from "@mui/material";
import type { Task } from "@shared/contracts/generated/daemon";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { TaskPriorityIcon } from "./TaskPriorityIcon";

type TaskPrioritySelectProps = {
  value: Task["priority"];
  onChange: (priority: Task["priority"]) => void;
  disabled: boolean;
};

const PRIORITY_OPTIONS: Task["priority"][] = ["low", "medium", "high"];
const PRIORITY_VALUE_SX = { display: "flex", alignItems: "center", gap: 0.75 };

/** Select for the priority of a new Local Task. */
export function TaskPrioritySelect({ value, onChange, disabled }: TaskPrioritySelectProps) {
  const { t } = useTranslation();
  const handleChange = useCallback(
    (event: SelectChangeEvent<Task["priority"]>) => onChange(event.target.value),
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
            <TaskPriorityIcon priority={value} />
            {t(`localTask.priority.${value}`)}
          </Box>
        )}
      >
        {PRIORITY_OPTIONS.map((priorityOption) => (
          <MenuItem key={priorityOption} value={priorityOption}>
            <TaskPriorityIcon priority={priorityOption} />
            <Box component="span" sx={{ ml: 0.75 }}>
              {t(`localTask.priority.${priorityOption}`)}
            </Box>
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
