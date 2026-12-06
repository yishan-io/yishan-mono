import {
  Autocomplete,
  type AutocompleteRenderInputParams,
  Box,
  CircularProgress,
  TextField,
  Typography,
} from "@mui/material";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { VirtualizedListbox } from "@renderer/ui/common/VirtualizedListbox";
import type { Task } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { useLocalTaskLinkCandidates } from "../../hooks/useWorkspaceLocalTasks";
import { linkLocalTaskWorkspace } from "../../mutations/taskMutations";

const NO_TASKS: Task[] = [];

type Props = {
  open: boolean;
  workspaceId: string;
  onClose: () => void;
};

/** Links an existing, not-currently-linked Local Task to the selected workspace. */
export function LinkTaskDialog({ open, workspaceId, onClose }: Props) {
  const { mutateAsync: linkWorkspace } = useLocalTaskMutation(linkLocalTaskWorkspace);
  const { t } = useTranslation();
  const { isMutationLoading } = useLocalTaskMutationState();
  const candidatesQuery = useLocalTaskLinkCandidates(workspaceId, open);
  const candidates = candidatesQuery.data ?? NO_TASKS;
  const [task, setTask] = useState<Task | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submissionLockRef = useRef(false);
  const isCandidateLoading = candidatesQuery.isPending || candidatesQuery.isFetching;
  const busy = isMutationLoading || isSubmitting;

  // Each opening, or a switch to another workspace, starts with an empty form.
  const [formKey, setFormKey] = useState({ open, workspaceId });
  if (formKey.open !== open || formKey.workspaceId !== workspaceId) {
    setFormKey({ open, workspaceId });
    if (open) {
      setTask(null);
      setSubmitError(null);
    }
  }

  const handleTaskChange = useCallback((_event: React.SyntheticEvent, nextTask: Task | null) => setTask(nextTask), []);
  const getTaskLabel = useCallback((option: Task) => option.title, []);
  const renderTaskInput = useCallback((params: AutocompleteRenderInputParams) => <TextField {...params} />, []);
  const retryCandidates = useCallback(() => void candidatesQuery.refetch(), [candidatesQuery.refetch]);
  const resetAndClose = useCallback(() => {
    setTask(null);
    setSubmitError(null);
    onClose();
  }, [onClose]);
  const handleLink = useCallback(async () => {
    if (!task || busy || submissionLockRef.current) return;
    submissionLockRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await linkWorkspace({ taskId: task.id, workspaceId });
      resetAndClose();
    } catch (error) {
      setSubmitError(getErrorMessage(error));
    } finally {
      submissionLockRef.current = false;
      setIsSubmitting(false);
    }
  }, [busy, linkWorkspace, resetAndClose, task, workspaceId]);

  return (
    <FormDialog
      open={open}
      title={t("localTask.link.title")}
      error={submitError}
      submitLabel={t("localTask.actions.link")}
      canSubmit={Boolean(task)}
      busy={busy}
      onSubmit={() => void handleLink()}
      onClose={resetAndClose}
    >
      {isCandidateLoading ? (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <CircularProgress size={18} aria-label={t("localTask.link.loadingCandidates")} />
          <Typography variant="body2" color="textSecondary">
            {t("localTask.link.loadingCandidates")}
          </Typography>
        </Box>
      ) : candidatesQuery.isError ? (
        <ErrorRetryAlert message={getErrorMessage(candidatesQuery.error)} onRetry={retryCandidates} />
      ) : (
        <FormField label={t("localTask.link.task")}>
          {({ id }) => (
            <Autocomplete
              id={id}
              disabled={busy}
              options={candidates}
              value={task}
              onChange={handleTaskChange}
              getOptionLabel={getTaskLabel}
              noOptionsText={t("localTask.link.noCandidates")}
              renderInput={renderTaskInput}
              slotProps={{ listbox: { component: VirtualizedListbox } }}
            />
          )}
        </FormField>
      )}
    </FormDialog>
  );
}
