import { FormControl, MenuItem, Select, type SelectChangeEvent } from "@mui/material";
import type { Task } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { TaskStatusLabel } from "./TaskStatusLabel";
import { COMPACT_TASK_SELECT_SX, TASK_STATUSES } from "./taskOptions";

type Props = {
  value: Task["status"];
  onChange: (status: Task["status"]) => void;
  disabled: boolean;
  /** Smaller text and padding, for metadata sidebars. */
  compact?: boolean;
};

/** Select for a Local Task status. */
export function TaskStatusSelect({ value, onChange, disabled, compact = false }: Props) {
  const { t } = useTranslation();

  return (
    <FormControl size="small" sx={compact ? { minWidth: 132 } : undefined}>
      <Select
        size="small"
        sx={compact ? COMPACT_TASK_SELECT_SX : undefined}
        value={value}
        onChange={(event: SelectChangeEvent<Task["status"]>) => onChange(event.target.value)}
        disabled={disabled}
        inputProps={{ "aria-label": t("localTask.fields.status") }}
        renderValue={() => <TaskStatusLabel status={value} />}
      >
        {TASK_STATUSES.map((status) => (
          <MenuItem key={status} value={status}>
            <TaskStatusLabel status={status} />
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
