import { Box, Stack, Typography } from "@mui/material";
import { FileTree } from "@renderer/domains/files";
import { LocalTaskKeyDisplay } from "@renderer/ui/task/LocalTaskKeyDisplay";
import type { ContextDetails, Details, Tag, Task } from "@shared/contracts/generated/daemon";
import { useCallback } from "react";
import type { LocalTaskPriority, LocalTaskStatus } from "../../localTaskTypes";
import { LocalTaskTagsInlineEditor } from "../tags/LocalTaskTagsInlineEditor";
import { WorkspaceTaskLocationMetadata } from "./WorkspaceTaskLocationMetadata";
import { WorkspaceTaskMetadataField } from "./WorkspaceTaskMetadataField";
import { WorkspaceTaskStatusPrioritySelects } from "./WorkspaceTaskStatusPrioritySelects";

type WorkspaceTaskMetadataSidebarProps = {
  task: Task;
  context?: ContextDetails;
  details?: Details;
  updatedAt: string;
  showLocationMetadata: boolean;
  showStatusAndPriority: boolean;
  showTags: boolean;
  isSticky: boolean;
  isMutationLoading: boolean;
  tagCatalog: Tag[];
  onStatusChange: (status: LocalTaskStatus) => void;
  onPriorityChange: (priority: LocalTaskPriority) => void;
  onTagIdsChange: (tagIds: string[]) => Promise<unknown>;
  onCreateTag: (name: string) => Promise<Tag>;
  onProjectNavigate?: (projectId: string) => void;
  onWorkspaceNavigate?: (workspaceId: string, projectId: string) => void;
  onContextFileOpen?: (fileName: ContextDetails["files"][number]["name"]) => void;
  t: (key: string) => string;
};

/** Renders editable Local Task metadata beside its description. */
export function WorkspaceTaskMetadataSidebar({
  task,
  context,
  details,
  updatedAt,
  showLocationMetadata,
  showStatusAndPriority,
  showTags,
  isSticky,
  isMutationLoading,
  tagCatalog,
  onStatusChange,
  onPriorityChange,
  onTagIdsChange,
  onCreateTag,
  onProjectNavigate,
  onWorkspaceNavigate,
  onContextFileOpen,
  t,
}: WorkspaceTaskMetadataSidebarProps) {
  const handleContextFileSelect = useCallback(
    (path: string, isDirectory: boolean) => {
      if (isDirectory) return;
      const file = context?.files.find((contextFile) => contextFile.name === path);
      if (file) onContextFileOpen?.(file.name);
    },
    [context?.files, onContextFileOpen],
  );

  return (
    <Stack
      data-testid="local-task-details-sidebar"
      spacing={3}
      sx={{ minWidth: 0, position: isSticky ? "sticky" : "static", top: 0, alignSelf: "start" }}
    >
      <WorkspaceTaskMetadataField label={t("localTask.fields.key")}>
        <LocalTaskKeyDisplay task={task} />
      </WorkspaceTaskMetadataField>
      {showStatusAndPriority ? (
        <>
          <WorkspaceTaskStatusPrioritySelects
            task={task}
            isMutationLoading={isMutationLoading}
            onStatusChange={onStatusChange}
            onPriorityChange={onPriorityChange}
            t={t}
          />
        </>
      ) : null}
      {showTags ? (
        <WorkspaceTaskMetadataField label={t("localTask.fields.tags")}>
          <LocalTaskTagsInlineEditor
            tagRefs={task.tagRefs}
            tagCatalog={tagCatalog}
            onTagIdsChange={onTagIdsChange}
            onCreateTag={onCreateTag}
            isMutationLoading={isMutationLoading}
          />
        </WorkspaceTaskMetadataField>
      ) : null}
      {showLocationMetadata ? (
        <>
          <WorkspaceTaskLocationMetadata
            task={task}
            details={details}
            onProjectNavigate={onProjectNavigate}
            onWorkspaceNavigate={onWorkspaceNavigate}
            t={t}
          />
        </>
      ) : null}
      <WorkspaceTaskMetadataField label={t("localTask.fields.updatedAt")}>
        <Typography variant="body2">{updatedAt}</Typography>
      </WorkspaceTaskMetadataField>
      {context ? (
        <WorkspaceTaskMetadataField label={t("localTask.context.files")}>
          {context.files.length > 0 ? (
            <Box data-testid="task-context-file-tree" sx={{ height: 120 }}>
              <FileTree
                files={context.files.map((file) => file.name)}
                onSelectEntry={({ path, isDirectory }) => handleContextFileSelect(path, isDirectory)}
              />
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t("localTask.states.noValue")}
            </Typography>
          )}
        </WorkspaceTaskMetadataField>
      ) : null}
    </Stack>
  );
}
