import { Box } from "@mui/material";
import type { Task } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { TaskPriorityIcon } from "./TaskPriorityIcon";

type Props = { priority: Task["priority"] };

/** A Local Task priority: its icon and its name. */
export function TaskPriorityLabel({ priority }: Props) {
  const { t } = useTranslation();

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
      <TaskPriorityIcon priority={priority} />
      {t(`localTask.priority.${priority}`)}
    </Box>
  );
}
