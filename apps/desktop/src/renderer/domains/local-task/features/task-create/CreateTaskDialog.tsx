import { Alert, Box, Stack, TextField } from "@mui/material";
import { getQueryScope } from "@renderer/domains/session";
import { useProjects } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { ProjectField } from "@renderer/ui/project/ProjectField";
import { TaskPrioritySelect } from "@renderer/ui/task/TaskPrioritySelect";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import type { Task } from "@yishan-io/core/daemon/generated";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isExternalUrl } from "../../externalUrl";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { createAndLinkLocalTask, createLocalTask, linkLocalTaskWorkspace } from "../../mutations/taskMutations";
import { localTaskQueries } from "../../queries/localTaskQueries";
import { localTaskTemplateStore } from "../../state/localTaskTemplateStore";
import { TagsEditor } from "../tags/TagsEditor";
import { DescriptionEditor } from "./DescriptionEditor";
import { TemplatePicker } from "./TemplatePicker";

type Props = {
  open: boolean;
  onClose: () => void;
  workspaceId?: string;
};

/** Collects metadata and creates one Local Task. */
export function CreateTaskDialog({ open, onClose, workspaceId }: Props) {
  const { mutateAsync: createTask } = useLocalTaskMutation(createLocalTask);
  const { mutateAsync: linkWorkspace } = useLocalTaskMutation(linkLocalTaskWorkspace);
  const { mutateAsync: createAndLinkTask } = useLocalTaskMutation(createAndLinkLocalTask);
  const { t } = useTranslation();
  const projectOptions = useProjects();
  const { isMutationLoading } = useLocalTaskMutationState();
  const [projectId, setProjectId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Task["priority"]>("medium");
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [externalUrl, setExternalUrl] = useState("");
  const isExternalUrlInvalid = externalUrl.trim() !== "" && !isExternalUrl(externalUrl.trim());
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdTask, setCreatedTask] = useState<Task | null>(null);
  const [partialLinkError, setPartialLinkError] = useState<string | null>(null);
  const createAttemptIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) createAttemptIdRef.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let isCancelled = false;
    const loadTemplateDescription = async () => {
      const { agentDefaultId, templates } = await rendererQueryClient
        .fetchQuery(localTaskQueries.templates(getQueryScope()))
        .catch((error: unknown) => {
          console.error("Failed to load Local Task templates", getErrorMessage(error));
          return { agentDefaultId: "", templates: [] };
        });
      if (isCancelled) return;
      const { selectedTemplateId } = localTaskTemplateStore.getState();
      // A template picked earlier may have been deleted in settings since.
      const template =
        templates?.find((candidate) => candidate.id === selectedTemplateId) ??
        templates?.find((candidate) => candidate.id === agentDefaultId);
      setDescription(template?.content ?? "");
    };
    void loadTemplateDescription();
    return () => {
      isCancelled = true;
    };
  }, [open]);
  const tagRefs = useMemo(() => tagIds.map((id) => ({ id })), [tagIds]);
  const handleTagIdsChange = useCallback((nextTagIds: string[]) => {
    setSubmitError(null);
    setTagIds(nextTagIds);
  }, []);
  const resetAndClose = useCallback(() => {
    createAttemptIdRef.current = null;
    setProjectId(null);
    setTitle("");
    setDescription("");
    setPriority("medium");
    setTagIds([]);
    setExternalUrl("");
    setSubmitError(null);
    setCreatedTask(null);
    setPartialLinkError(null);
    onClose();
  }, [onClose]);
  const handleSubmit = useCallback(async () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle || isExternalUrlInvalid || isMutationLoading) return;
    setSubmitError(null);
    setPartialLinkError(null);
    try {
      if (workspaceId && createdTask) {
        await linkWorkspace({ taskId: createdTask.id, workspaceId });
        resetAndClose();
        return;
      }
      const createAttemptId = createAttemptIdRef.current ?? generateId();
      createAttemptIdRef.current = createAttemptId;
      const input = {
        id: createAttemptId,
        projectId: projectId ?? undefined,
        title: trimmedTitle,
        description: description.trim(),
        priority,
        externalUrl: externalUrl.trim() || undefined,
        tagIds,
      };
      if (!workspaceId) {
        await createTask(input);
        createAttemptIdRef.current = null;
        resetAndClose();
        return;
      }
      const result = await createAndLinkTask({ input, workspaceId });
      createAttemptIdRef.current = null;
      if (result.status === "created") {
        setCreatedTask(result.task);
        setPartialLinkError(result.linkError);
        return;
      }
      resetAndClose();
    } catch (error) {
      const errorMessage = getErrorMessage(error);
      if (createdTask) setPartialLinkError(errorMessage);
      else setSubmitError(errorMessage);
    }
  }, [
    createAndLinkTask,
    createTask,
    createdTask,
    description,
    externalUrl,
    isExternalUrlInvalid,
    isMutationLoading,
    linkWorkspace,
    priority,
    projectId,
    resetAndClose,
    tagIds,
    title,
    workspaceId,
  ]);

  return (
    <FormDialog
      open={open}
      title={t("localTask.create.title")}
      error={submitError}
      submitLabel={createdTask ? t("localTask.actions.retryLink") : t("localTask.actions.create")}
      canSubmit={Boolean(title.trim()) && !isExternalUrlInvalid}
      busy={isMutationLoading}
      maxWidth="md"
      onSubmit={() => void handleSubmit()}
      onClose={resetAndClose}
    >
      {createdTask && partialLinkError ? (
        <Alert severity="warning">
          {t("localTask.create.linkFailed", {
            title: createdTask.title,
            taskId: createdTask.key ?? t("localTask.states.uuidKeyPending", { taskId: createdTask.id }),
            error: partialLinkError,
          })}
        </Alert>
      ) : null}
      <Stack direction="row" spacing={2}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <FormField label={t("localTask.fields.project")}>
            {({ id }) => (
              <ProjectField
                id={id}
                clearable
                options={projectOptions}
                value={projectId}
                onChange={setProjectId}
                disabled={isMutationLoading || Boolean(createdTask)}
              />
            )}
          </FormField>
        </Box>
        <FormField label={t("localTask.fields.priority")}>
          <TaskPrioritySelect
            value={priority}
            onChange={setPriority}
            disabled={isMutationLoading || Boolean(createdTask)}
          />
        </FormField>
      </Stack>
      <FormField label={t("localTask.fields.title")}>
        {({ id }) => (
          <TextField
            id={id}
            autoFocus
            required
            fullWidth
            disabled={isMutationLoading || Boolean(createdTask)}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        )}
      </FormField>
      <FormField label={t("localTask.fields.description")}>
        <TemplatePicker onDescriptionChange={setDescription} disabled={isMutationLoading || Boolean(createdTask)} />
        <DescriptionEditor
          value={description}
          onChange={setDescription}
          disabled={isMutationLoading || Boolean(createdTask)}
          ariaLabel={t("localTask.fields.description")}
        />
      </FormField>
      <FormField label={t("localTask.fields.externalUrl")}>
        {({ id }) => (
          <TextField
            id={id}
            fullWidth
            disabled={isMutationLoading || Boolean(createdTask)}
            value={externalUrl}
            placeholder={t("localTask.externalUrl.placeholder")}
            error={isExternalUrlInvalid}
            helperText={isExternalUrlInvalid ? t("localTask.externalUrl.invalid") : undefined}
            onChange={(event) => setExternalUrl(event.target.value)}
          />
        )}
      </FormField>
      <FormField label={t("localTask.fields.tags")}>
        <TagsEditor
          tagRefs={tagRefs}
          onTagIdsChange={handleTagIdsChange}
          onError={setSubmitError}
          disabled={Boolean(createdTask)}
        />
      </FormField>
    </FormDialog>
  );
}
