import { Alert, Box, Divider } from "@mui/material";
import { AddButton } from "@renderer/ui/common/AddButton";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import type { Template } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { Fragment, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalTaskTemplates, useSaveLocalTaskTemplates } from "../../hooks/useLocalTaskCatalogs";
import { DEFAULT_LOCAL_TASK_TEMPLATE } from "../../state/localTaskTemplateStore";
import { TemplateEditorDialog } from "./TemplateEditorDialog";
import { TemplateRow } from "./TemplateRow";
import { MAX_CUSTOM_TEMPLATES, isBuiltInTemplate, removeTemplate } from "./templateCollection";

/** Lists the task templates and creates, edits, deletes them or picks the agent default. */
export function TaskTemplatesSettingsView() {
  const { t } = useTranslation();
  const templatesQuery = useLocalTaskTemplates();
  const saveTemplates = useSaveLocalTaskTemplates();
  const templates = templatesQuery.data?.templates ?? null;
  const agentDefaultId = templatesQuery.data?.agentDefaultId ?? DEFAULT_LOCAL_TASK_TEMPLATE.id;
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  // Kept after closing so the dialog does not change while it fades out.
  const [editorTemplate, setEditorTemplate] = useState<Template | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState<Template | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const isBusy = saveTemplates.isPending;
  const customCount = templates?.filter((template) => !isBuiltInTemplate(template.id)).length ?? 0;
  const isAtLimit = customCount >= MAX_CUSTOM_TEMPLATES;

  const openEditor = useCallback((template: Template | null) => {
    setMutationError(null);
    setEditorTemplate(template);
    setIsEditorOpen(true);
  }, []);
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
      <SettingsSectionHeader
        title={t("localTask.templates.settings.title")}
        description={t("localTask.templates.settings.description", { max: MAX_CUSTOM_TEMPLATES })}
        action={
          <AddButton
            label={t("localTask.templates.add")}
            disabled={!templates || isBusy || isAtLimit}
            onClick={() => openEditor(null)}
          />
        }
      />
      <SettingsCard>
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
          <Box
            component="ul"
            aria-label={t("localTask.templates.settings.list")}
            sx={{ listStyle: "none", m: 0, p: 0 }}
          >
            {templates.map((template, index) => (
              <Fragment key={template.id}>
                {index > 0 ? <Divider component="li" aria-hidden /> : null}
                <TemplateRow
                  template={template}
                  isAgentDefault={template.id === agentDefaultId}
                  disabled={isBusy}
                  onOpen={() => openEditor(template)}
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
      </SettingsCard>
      <TemplateEditorDialog open={isEditorOpen} template={editorTemplate} onClose={() => setIsEditorOpen(false)} />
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
