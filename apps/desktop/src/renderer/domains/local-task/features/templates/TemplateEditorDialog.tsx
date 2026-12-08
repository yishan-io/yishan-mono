import { TextField } from "@mui/material";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import type { Template } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalTaskTemplates, useSaveLocalTaskTemplates } from "../../hooks/useLocalTaskCatalogs";
import { DEFAULT_LOCAL_TASK_TEMPLATE } from "../../state/localTaskTemplateStore";
import { DescriptionEditor } from "../task-create/DescriptionEditor";
import {
  MAX_CUSTOM_TEMPLATES,
  MAX_TEMPLATE_CONTENT_LENGTH,
  MAX_TEMPLATE_NAME_LENGTH,
  isBuiltInTemplate,
  upsertTemplate,
  validateTemplateDraft,
} from "./templateCollection";

type Props = {
  open: boolean;
  /** The template to edit or view; null creates a new one. */
  template: Template | null;
  onClose: () => void;
};

const NEW_TEMPLATE_CONTENT = DEFAULT_LOCAL_TASK_TEMPLATE.content;

/** Creates or edits one custom task template; the built-in template opens read-only. */
export function TemplateEditorDialog({ open, template, onClose }: Props) {
  const { t } = useTranslation();
  const templatesQuery = useLocalTaskTemplates();
  const saveTemplates = useSaveLocalTaskTemplates();
  const [name, setName] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const isReadOnly = template !== null && isBuiltInTemplate(template.id);
  const isNew = template === null;

  useEffect(() => {
    if (!open) return;
    setName(template?.name ?? "");
    setContent(template?.content ?? NEW_TEMPLATE_CONTENT);
    setError(null);
  }, [open, template]);

  const handleSubmit = useCallback(async () => {
    const collection = templatesQuery.data;
    if (isReadOnly || !collection) return;
    const draft: Template = { id: template?.id ?? generateId(), name: name.trim(), content };
    const draftError = validateTemplateDraft(collection.templates, draft, isNew);
    if (draftError) {
      setError(
        t(`localTask.templates.errors.${draftError}`, {
          max: MAX_CUSTOM_TEMPLATES,
          maxName: MAX_TEMPLATE_NAME_LENGTH,
          maxContent: MAX_TEMPLATE_CONTENT_LENGTH,
        }),
      );
      return;
    }
    setError(null);
    try {
      await saveTemplates.mutateAsync({
        templates: upsertTemplate(collection.templates, draft),
        agentDefaultId: collection.agentDefaultId,
      });
      onClose();
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    }
  }, [content, isNew, isReadOnly, name, onClose, saveTemplates.mutateAsync, t, template?.id, templatesQuery.data]);

  const title = isReadOnly
    ? t("localTask.templates.viewTitle")
    : isNew
      ? t("localTask.templates.createTitle")
      : t("localTask.templates.editTitle");

  return (
    <FormDialog
      open={open}
      title={title}
      error={error}
      submitLabel={isReadOnly ? undefined : t("localTask.templates.save")}
      cancelLabel={isReadOnly ? t("common.actions.close") : undefined}
      canSubmit={Boolean(name.trim() && content.trim())}
      busy={saveTemplates.isPending}
      maxWidth="md"
      submitKey="mod-enter"
      onSubmit={() => void handleSubmit()}
      onClose={onClose}
    >
      <FormField label={t("localTask.templates.name")}>
        {({ id }) => (
          <TextField
            id={id}
            autoFocus={!isReadOnly}
            required
            fullWidth
            size="small"
            disabled={isReadOnly || saveTemplates.isPending}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </FormField>
      <FormField label={t("localTask.templates.content")}>
        <DescriptionEditor
          value={content}
          onChange={setContent}
          disabled={isReadOnly || saveTemplates.isPending}
          ariaLabel={t("localTask.templates.content")}
        />
      </FormField>
    </FormDialog>
  );
}
