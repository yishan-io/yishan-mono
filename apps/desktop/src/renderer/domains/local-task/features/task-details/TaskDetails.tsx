import { Box, Stack, Typography } from "@mui/material";
import type { Task } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import type { LocalTaskContextFileName } from "../../localTaskTypes";
import { DescriptionMarkdown } from "./DescriptionMarkdown";
import { DetailsSidebar } from "./DetailsSidebar";
import { TagsField } from "./TagsField";

type Props = {
  task: Task;
  /** "stacked" fits a narrow pane whose header already holds status and priority. */
  layout: TaskDetailsLayout;
  onContextFileOpen?: (fileName: LocalTaskContextFileName) => void;
};

/** How task content and metadata share the pane. */
export type TaskDetailsLayout = "side-by-side" | "stacked";

/** A Local Task's content and editable metadata. */
export function TaskDetails({ task, layout, onContextFileOpen }: Props) {
  const { t } = useTranslation();
  const isStacked = layout === "stacked";

  return (
    <Box sx={{ width: 1200, maxWidth: "100%", mx: "auto", mt: 2, containerType: "inline-size" }}>
      <Box
        data-testid="local-task-detail-layout"
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: isStacked ? "minmax(0, 1fr)" : "minmax(0, 1fr) 350px",
          "@container (max-width: 400px)": { gridTemplateColumns: "minmax(0, 1fr)" },
        }}
      >
        <Stack spacing={1} sx={{ minWidth: 0 }}>
          <Box>
            <Typography component="h1" variant="h5" sx={{ mb: 3, fontWeight: 700 }}>
              {task.title}
            </Typography>
          </Box>
          {isStacked ? <TagsField task={task} /> : null}
          <DescriptionMarkdown content={task.description || t("localTask.states.noDescription")} />
        </Stack>
        <DetailsSidebar task={task} layout={layout} onContextFileOpen={onContextFileOpen} />
      </Box>
    </Box>
  );
}
