import { Box, Stack, Typography } from "@mui/material";
import { FileTree } from "@renderer/domains/files";
import { MetadataField } from "@renderer/ui/task/MetadataField";
import { TaskKey } from "@renderer/ui/task/TaskKey";
import type { ContextDetails, Details, Tag, Task } from "@shared/contracts/generated/daemon";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { LocalTaskPriority, LocalTaskStatus } from "../../localTaskTypes";
import { LocalTaskTagsInlineEditor } from "../tags/LocalTaskTagsInlineEditor";
import { WorkspaceTaskLocationMetadata } from "./WorkspaceTaskLocationMetadata";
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
}: WorkspaceTaskMetadataSidebarProps) {
  const { t } = useTranslation();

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
      <MetadataField label={t("localTask.fields.key")}>
        <TaskKey task={task} />
      </MetadataField>
      {showStatusAndPriority ? (
        <>
          <WorkspaceTaskStatusPrioritySelects
            task={task}
            isMutationLoading={isMutationLoading}
            onStatusChange={onStatusChange}
            onPriorityChange={onPriorityChange}
          />
        </>
      ) : null}
      {showTags ? (
        <MetadataField label={t("localTask.fields.tags")}>
          <LocalTaskTagsInlineEditor
            tagRefs={task.tagRefs}
            tagCatalog={tagCatalog}
            onTagIdsChange={onTagIdsChange}
            onCreateTag={onCreateTag}
            isMutationLoading={isMutationLoading}
          />
        </MetadataField>
      ) : null}
      {showLocationMetadata ? (
        <>
          <WorkspaceTaskLocationMetadata
            task={task}
            details={details}
            onProjectNavigate={onProjectNavigate}
            onWorkspaceNavigate={onWorkspaceNavigate}
          />
        </>
      ) : null}
      <MetadataField label={t("localTask.fields.updatedAt")}>
        <Typography variant="body2">{updatedAt}</Typography>
      </MetadataField>
      {context ? (
        <MetadataField label={t("localTask.context.files")}>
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
        </MetadataField>
      ) : null}
    </Stack>
  );
}
