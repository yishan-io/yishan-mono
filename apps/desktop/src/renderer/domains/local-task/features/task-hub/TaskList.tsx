import { Box, Button, IconButton, Paper, Tooltip, Typography } from "@mui/material";
import { renderProjectIcon } from "@renderer/ui/project/projectIcons";
import { TaskKey } from "@renderer/ui/task/TaskKey";
import { TaskPriorityIcon } from "@renderer/ui/task/TaskPriorityIcon";
import { TaskStatusIcon } from "@renderer/ui/task/TaskStatusIcon";
import { TaskStatusMenu } from "@renderer/ui/task/TaskStatusMenu";
import { TaskTagLabels } from "@renderer/ui/task/TaskTagLabels";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Task } from "@yishan-io/core/daemon/generated";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { updateLocalTask } from "../../mutations/taskMutations";
import { DONE_PAGE_SIZE, groupTaskRows } from "./groupTasks";
import { GROUP_ROW_HEIGHT, TaskGroupRow } from "./TaskGroupRow";

const TASK_ROW_ESTIMATE = 44;
const TASK_LIST_DATA_COLUMNS = "1.75rem minmax(3.25rem, 4.5rem) 1.75rem minmax(0, 1fr)";
type ProjectDisplay = { name: string; icon: string; color: string };

type Props = {
  tasks: Task[];
  onSelect: (taskId: string) => void;
  projectDisplayById: Readonly<Record<string, ProjectDisplay>>;
  folderProjectIds: ReadonlySet<string>;
  unavailableTaskIds: ReadonlySet<string>;
  creatingTaskIds: ReadonlySet<string>;
  onCreateWorkspace: (task: Task) => void;
};

/** Renders the virtualized Local Task list under status headings: in hand, new, then the folded finished ones. */
export function TaskList({
  tasks,
  onSelect,
  projectDisplayById,
  folderProjectIds,
  unavailableTaskIds,
  creatingTaskIds,
  onCreateWorkspace,
}: Props) {
  const { t } = useTranslation();
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
  const { isMutationLoading } = useLocalTaskMutationState();
  const { mutate: updateTask } = useLocalTaskMutation(updateLocalTask);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [statusMenuAnchor, setStatusMenuAnchor] = useState<HTMLButtonElement | null>(null);
  const [statusMenuTask, setStatusMenuTask] = useState<Task | null>(null);
  const handleCloseStatusMenu = useCallback(() => {
    setStatusMenuAnchor(null);
    setStatusMenuTask(null);
  }, []);
  const handleOpenStatusMenu = useCallback((event: React.MouseEvent<HTMLButtonElement>, task: Task) => {
    event.stopPropagation();
    setStatusMenuAnchor(event.currentTarget);
    setStatusMenuTask(task);
  }, []);
  const handleStatusChange = (status: Task["status"]) => {
    if (statusMenuTask) updateTask({ taskId: statusMenuTask.id, input: { status } });
  };

  // The groups the user opened or folded against their default.
  const [toggledGroups, setToggledGroups] = useState<ReadonlySet<Task["status"]>>(() => new Set());
  // How many finished tasks the opened Done group shows: a page at first, a page more each time.
  const [doneShown, setDoneShown] = useState(DONE_PAGE_SIZE);
  const items = useMemo(() => groupTaskRows(tasks, toggledGroups, doneShown), [tasks, toggledGroups, doneShown]);
  const toggleGroup = (status: Task["status"]) =>
    setToggledGroups((current) => {
      const next = new Set(current);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (items[index]?.kind === "task" ? TASK_ROW_ESTIMATE : GROUP_ROW_HEIGHT),
    measureElement: (element) => element.getBoundingClientRect().height,
    overscan: 8,
  });

  return (
    <Box ref={scrollRef} sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
      <Box component="table" aria-label={t("localTask.title")} sx={{ width: "100%", tableLayout: "fixed" }}>
        <Box component="tbody" sx={{ display: "block", height: virtualizer.getTotalSize(), position: "relative" }}>
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const item = items[virtualRow.index];
            if (!item) return null;
            if (item.kind !== "task") {
              return (
                <TaskGroupRow
                  key={`${item.kind}-${item.status}`}
                  item={item}
                  rowRef={virtualizer.measureElement}
                  index={virtualRow.index}
                  start={virtualRow.start}
                  onToggle={toggleGroup}
                  onShowMore={() => setDoneShown((shown) => shown + DONE_PAGE_SIZE)}
                  onShowFewer={() => setDoneShown(DONE_PAGE_SIZE)}
                />
              );
            }
            const task = item.task;
            const project = task.projectId ? projectDisplayById[task.projectId] : undefined;
            const canCreateWorkspace =
              task.projectId &&
              !folderProjectIds.has(task.projectId) &&
              !task.hasActiveWorkspace &&
              task.status !== "done" &&
              task.status !== "cancelled";
            const isWorkspaceCreationDisabled = unavailableTaskIds.has(task.id) || creatingTaskIds.has(task.id);
            return (
              <Paper
                component="tr"
                key={task.id}
                ref={virtualizer.measureElement}
                data-index={virtualRow.index}
                elevation={0}
                style={{ transform: `translateY(${virtualRow.start}px)` }}
                onClick={() => onSelect(task.id)}
                sx={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  minHeight: TASK_ROW_ESTIMATE,
                  px: 1.5,
                  py: 0.5,
                  display: "grid",
                  gridTemplateColumns: TASK_LIST_DATA_COLUMNS,
                  alignItems: "center",
                  columnGap: 0.5,
                  color: "inherit",
                  bgcolor: "transparent",
                  boxShadow: "none",
                  "&:hover": { bgcolor: "action.hover" },
                  // Start a workspace is a rare action: it shows on the row under the pointer or keyboard focus.
                  "& .task-row-action": { opacity: 0 },
                  "&:hover .task-row-action, &:focus-within .task-row-action": { opacity: 1 },
                }}
              >
                <Box component="td" sx={{ p: 0 }}>
                  <Tooltip title={t(`localTask.priority.${task.priority}`)}>
                    <Box>
                      <TaskPriorityIcon
                        priority={task.priority}
                        aria-label={`${t("localTask.fields.priority")}: ${t(`localTask.priority.${task.priority}`)}`}
                      />
                    </Box>
                  </Tooltip>
                </Box>
                <Box component="td" sx={{ minWidth: 0, overflow: "hidden", p: 0 }}>
                  <TaskKey task={task} />
                </Box>
                <Box component="td" sx={{ p: 0 }}>
                  <Tooltip describeChild title={t(`localTask.status.${task.status}`)}>
                    <Box component="span">
                      <IconButton
                        size="small"
                        aria-label={t(`localTask.status.${task.status}`)}
                        disabled={isMutationLoading}
                        onClick={(event) => handleOpenStatusMenu(event, task)}
                      >
                        <TaskStatusIcon status={task.status} />
                      </IconButton>
                    </Box>
                  </Tooltip>
                </Box>
                <Box component="td" sx={{ minWidth: 0, p: 0 }}>
                  <Box
                    component="button"
                    type="button"
                    aria-label={task.title}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(task.id);
                    }}
                    sx={{
                      width: "100%",
                      minWidth: 0,
                      p: 0,
                      display: "flex",
                      alignItems: "center",
                      gap: 1.5,
                      textAlign: "left",
                      color: "inherit",
                      bgcolor: "transparent",
                      border: 0,
                      cursor: "pointer",
                    }}
                  >
                    <Typography sx={{ flex: 1, minWidth: 0, fontSize: "0.8125rem" }} noWrap>
                      {task.title}
                    </Typography>
                    <TaskTagLabels tagRefs={task.tagRefs} maxVisible={2} tagCatalog={tagCatalog} />
                    {project || task.projectId ? (
                      // The project as grey words after the title, its icon in the project's color: no chip.
                      <Box
                        component="span"
                        sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, minWidth: 0, flexShrink: 0 }}
                      >
                        {project ? (
                          <Box component="span" sx={{ display: "inline-flex", color: project.color }}>
                            {renderProjectIcon(project.icon, 12)}
                          </Box>
                        ) : null}
                        <Typography component="span" variant="caption" color="textSecondary" noWrap>
                          {project?.name ?? task.projectId}
                        </Typography>
                      </Box>
                    ) : null}
                  </Box>
                </Box>
                {canCreateWorkspace ? (
                  // Rarely used: shown over the row's right end on hover, so it takes no column.
                  <Box
                    component="td"
                    sx={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", p: 0 }}
                  >
                    <Button
                      className="task-row-action"
                      size="small"
                      // Opaque, so the tags and project under it do not show through.
                      sx={{ bgcolor: "background.default", "&:hover": { bgcolor: "background.default" } }}
                      disabled={isWorkspaceCreationDisabled}
                      aria-label={t("localTask.actions.startWorkspaceForTask", { title: task.title })}
                      onClick={(event) => {
                        event.stopPropagation();
                        onCreateWorkspace(task);
                      }}
                    >
                      {t("localTask.actions.createWorkspace")}
                    </Button>
                  </Box>
                ) : null}
              </Paper>
            );
          })}
        </Box>
      </Box>
      <TaskStatusMenu
        anchorEl={statusMenuAnchor}
        disabled={isMutationLoading}
        onSelect={handleStatusChange}
        onClose={handleCloseStatusMenu}
      />
    </Box>
  );
}
