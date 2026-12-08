import { Alert, Box, Divider } from "@mui/material";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import type { Template } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { Fragment, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalTaskTemplates, useSaveLocalTaskTemplates } from "../../hooks/useLocalTaskCatalogs";
import { DEFAULT_LOCAL_TASK_TEMPLATE } from "../../state/localTaskTemplateStore";
import { TemplateRow } from "./TemplateRow";
import { MAX_CUSTOM_TEMPLATES, isBuiltInTemplate, removeTemplate } from "./templateCollection";

type Props = {
  /** Opens the editor dialog on one template. */
  onOpen: (template: Template) => void;
};

/** Lists the task templates; sets the agent default and deletes templates. Editing opens through `onOpen`. */
export function TemplateList({ onOpen }: Props) {
  const { t } = useTranslation();
  const templatesQuery = useLocalTaskTemplates();
  const saveTemplates = useSaveLocalTaskTemplates();
  const templates = templatesQuery.data?.templates ?? null;
  const agentDefaultId = templatesQuery.data?.agentDefaultId ?? DEFAULT_LOCAL_TASK_TEMPLATE.id;
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState<Template | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const isBusy = saveTemplates.isPending;
  const customCount = templates?.filter((template) => !isBuiltInTemplate(template.id)).length ?? 0;
  const isAtLimit = customCount >= MAX_CUSTOM_TEMPLATES;

  const handleSetAgentDefault = useCallback(
    async (templateId: string) => {
      if (!templates || templateId === agentDefaultId) return;
      setMutationError(null);
      try {
        await saveTemplates.mutateAsync({ templates, agentDefaultId: templateId });
      } catch (error) {
        setMutationError(getErrorMessage(error));
      }
    },
    [agentDefaultId, saveTemplates.mutateAsync, templates],
  );
  const handleConfirmDelete = useCallback(async () => {
    if (!templates || !deletingTemplate) return;
    setDeleteError(null);
    try {
      await saveTemplates.mutateAsync(removeTemplate(templates, agentDefaultId, deletingTemplate.id));
      setDeletingTemplate(null);
    } catch (error) {
      setDeleteError(getErrorMessage(error));
    }
  }, [agentDefaultId, deletingTemplate, saveTemplates.mutateAsync, templates]);

  return (
    <>
      {mutationError ? (
        <Alert severity="error" sx={{ my: 1 }}>
          {mutationError}
        </Alert>
      ) : null}
      {isAtLimit ? (
        <Alert severity="info" sx={{ my: 1 }}>
          {t("localTask.templates.errors.tooMany", { max: MAX_CUSTOM_TEMPLATES })}
        </Alert>
      ) : null}
      {templatesQuery.error ? (
        <ErrorRetryAlert
          message={getErrorMessage(templatesQuery.error)}
          onRetry={() => void templatesQuery.refetch()}
          sx={{ my: 1 }}
        />
      ) : null}
      {!templates && !templatesQuery.error ? <CenteredSpinner label={t("localTask.templates.loading")} /> : null}
      {templates ? (
        <Box component="ul" aria-label={t("localTask.templates.settings.list")} sx={{ listStyle: "none", m: 0, p: 0 }}>
          {templates.map((template, index) => (
            <Fragment key={template.id}>
              {index > 0 ? <Divider component="li" aria-hidden /> : null}
              <TemplateRow
                template={template}
                isAgentDefault={template.id === agentDefaultId}
                disabled={isBusy}
                onOpen={() => {
                  setMutationError(null);
                  onOpen(template);
                }}
                onSetAgentDefault={() => void handleSetAgentDefault(template.id)}
                onDelete={() => {
                  setDeleteError(null);
                  setDeletingTemplate(template);
                }}
              />
            </Fragment>
          ))}
        </Box>
      ) : null}
      <ConfirmDialog
        open={Boolean(deletingTemplate)}
        title={t("localTask.templates.deleteTitle")}
        description={deleteError ?? t("localTask.templates.deleteDescription", { name: deletingTemplate?.name })}
        confirmLabel={t("localTask.templates.confirmDelete")}
        confirmColor="error"
        busy={isBusy}
        onCancel={() => setDeletingTemplate(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  );
}
