import { Box, FormControl, MenuItem, Select, type SelectChangeEvent } from "@mui/material";
import { LocalTaskPriorityIcon } from "@renderer/ui/task/LocalTaskPriorityIcon";
import { LocalTaskStatusIcon } from "@renderer/ui/task/LocalTaskStatusIcon";
import type { Task } from "@shared/contracts/generated/daemon";
import { useCallback } from "react";
import type { LocalTaskPriority, LocalTaskStatus } from "../../localTaskTypes";
import { WorkspaceTaskMetadataField } from "./WorkspaceTaskMetadataField";

type WorkspaceTaskStatusPrioritySelectsProps = {
  task: Task;
  isMutationLoading: boolean;
  onStatusChange: (status: LocalTaskStatus) => void;
  onPriorityChange: (priority: LocalTaskPriority) => void;
  t: (key: string) => string;
};

const STATUS_OPTIONS: LocalTaskStatus[] = ["new", "progressing", "done", "cancelled"];
const PRIORITY_OPTIONS: LocalTaskPriority[] = ["low", "medium", "high"];
const COMPACT_METADATA_SELECT_SX = { typography: "caption", "& .MuiSelect-select": { py: 0.5, pl: 1, pr: 4 } };

/** Status and priority selects in the Local Task metadata sidebar. */
export function WorkspaceTaskStatusPrioritySelects({
  task,
  isMutationLoading,
  onStatusChange,
  onPriorityChange,
  t,
}: WorkspaceTaskStatusPrioritySelectsProps) {
  const handleStatusChange = useCallback(
    (event: SelectChangeEvent<LocalTaskStatus>) => onStatusChange(event.target.value),
    [onStatusChange],
  );
  const handlePriorityChange = useCallback(
    (event: SelectChangeEvent<LocalTaskPriority>) => onPriorityChange(event.target.value),
    [onPriorityChange],
  );

  return (
    <>
      <WorkspaceTaskMetadataField label={t("localTask.fields.status")}>
        <FormControl size="small" sx={{ minWidth: 132 }}>
          <Select
            size="small"
            sx={COMPACT_METADATA_SELECT_SX}
            value={task.status}
            onChange={handleStatusChange}
            disabled={isMutationLoading}
            inputProps={{ "aria-label": t("localTask.fields.status") }}
            renderValue={() => (
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                <LocalTaskStatusIcon status={task.status} />
                {t(`localTask.status.${task.status}`)}
              </Box>
            )}
          >
            {STATUS_OPTIONS.map((status) => (
              <MenuItem key={status} value={status}>
                <LocalTaskStatusIcon status={status} />
                <Box component="span" sx={{ ml: 0.75 }}>
                  {t(`localTask.status.${status}`)}
                </Box>
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </WorkspaceTaskMetadataField>
      <WorkspaceTaskMetadataField label={t("localTask.fields.priority")}>
        <FormControl size="small" sx={{ minWidth: 132 }}>
          <Select
            size="small"
            sx={COMPACT_METADATA_SELECT_SX}
            value={task.priority}
            onChange={handlePriorityChange}
            disabled={isMutationLoading}
            inputProps={{ "aria-label": t("localTask.fields.priority") }}
            renderValue={() => (
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                <LocalTaskPriorityIcon priority={task.priority} />
                {t(`localTask.priority.${task.priority}`)}
              </Box>
            )}
          >
            {PRIORITY_OPTIONS.map((priority) => (
              <MenuItem key={priority} value={priority}>
                <LocalTaskPriorityIcon priority={priority} />
                <Box component="span" sx={{ ml: 0.75 }}>
                  {t(`localTask.priority.${priority}`)}
                </Box>
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </WorkspaceTaskMetadataField>
    </>
  );
}
