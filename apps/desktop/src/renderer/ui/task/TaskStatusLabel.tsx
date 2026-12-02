import { Box } from "@mui/material";
import type { Task } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { TaskStatusIcon } from "./TaskStatusIcon";

type Props = { status: Task["status"] };

/** A Local Task status: its icon and its name. */
export function TaskStatusLabel({ status }: Props) {
  const { t } = useTranslation();

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
      <TaskStatusIcon status={status} />
      {t(`localTask.status.${status}`)}
    </Box>
  );
}
