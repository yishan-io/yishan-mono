import { FormControl, MenuItem, Select, type SelectChangeEvent } from "@mui/material";
import type { Task } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { TaskPriorityLabel } from "./TaskPriorityLabel";
import { COMPACT_TASK_SELECT_SX, TASK_PRIORITIES } from "./taskOptions";

type Props = {
  value: Task["priority"];
  onChange: (priority: Task["priority"]) => void;
  disabled: boolean;
  /** Smaller text and padding, for metadata sidebars. */
  compact?: boolean;
};

/** Select for a Local Task priority. */
export function TaskPrioritySelect({ value, onChange, disabled, compact = false }: Props) {
  const { t } = useTranslation();

  return (
    <FormControl size="small" sx={compact ? { minWidth: 132 } : undefined}>
      <Select
        size="small"
        sx={compact ? COMPACT_TASK_SELECT_SX : undefined}
        value={value}
        onChange={(event: SelectChangeEvent<Task["priority"]>) => onChange(event.target.value)}
        disabled={disabled}
        inputProps={{ "aria-label": t("localTask.fields.priority") }}
        renderValue={() => <TaskPriorityLabel priority={value} />}
      >
        {TASK_PRIORITIES.map((priority) => (
          <MenuItem key={priority} value={priority}>
            <TaskPriorityLabel priority={priority} />
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
