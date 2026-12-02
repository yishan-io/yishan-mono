import { Menu, MenuItem } from "@mui/material";
import type { Task } from "@shared/contracts/generated/daemon";
import { TaskStatusLabel } from "./TaskStatusLabel";
import { TASK_STATUSES } from "./taskOptions";

type Props = {
  anchorEl: HTMLElement | null;
  disabled?: boolean;
  onSelect: (status: Task["status"]) => void;
  onClose: () => void;
};

/** Menu of Local Task statuses; choosing one closes it. */
export function TaskStatusMenu({ anchorEl, disabled, onSelect, onClose }: Props) {
  const handleSelect = (status: Task["status"]) => {
    onClose();
    onSelect(status);
  };

  return (
    <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={onClose}>
      {TASK_STATUSES.map((status) => (
        <MenuItem key={status} disabled={disabled} onClick={() => handleSelect(status)}>
          <TaskStatusLabel status={status} />
        </MenuItem>
      ))}
    </Menu>
  );
}
