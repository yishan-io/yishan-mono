import { Menu, MenuItem } from "@mui/material";
import type { Task } from "@shared/contracts/generated/daemon";
import { TaskPriorityLabel } from "./TaskPriorityLabel";
import { TASK_PRIORITIES } from "./taskOptions";

type Props = {
  anchorEl: HTMLElement | null;
  disabled?: boolean;
  onSelect: (priority: Task["priority"]) => void;
  onClose: () => void;
};

/** Menu of Local Task priorities; choosing one closes it. */
export function TaskPriorityMenu({ anchorEl, disabled, onSelect, onClose }: Props) {
  const handleSelect = (priority: Task["priority"]) => {
    onClose();
    onSelect(priority);
  };

  return (
    <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={onClose}>
      {TASK_PRIORITIES.map((priority) => (
        <MenuItem key={priority} disabled={disabled} onClick={() => handleSelect(priority)}>
          <TaskPriorityLabel priority={priority} />
        </MenuItem>
      ))}
    </Menu>
  );
}
