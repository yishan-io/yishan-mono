import { Box, Button, FormControl, MenuItem, Select } from "@mui/material";
import { LoadingLine } from "@renderer/ui/common/LoadingLine";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { LuSettings } from "react-icons/lu";
import { useNavigate } from "react-router-dom";
import { useLocalTaskTemplates } from "../../hooks/useLocalTaskCatalogs";
import { DEFAULT_LOCAL_TASK_TEMPLATE, localTaskTemplateStore } from "../../state/localTaskTemplateStore";

const TASK_TEMPLATES_SETTINGS_ROUTE = "/settings?tab=taskTemplates";

type Props = {
  /** Replaces the task-description draft with the chosen template's content. */
  onDescriptionChange: (description: string) => void;
  /** Closes the dialog before the picker opens the task templates settings page. */
  onLeave: () => void;
  /** Disables the picker while the task is being created. */
  disabled: boolean;
};

/** Picks the task template that fills a new Local Task's description. */
export function TemplatePicker({ onDescriptionChange, onLeave, disabled }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const templatesQuery = useLocalTaskTemplates();
  const templates = templatesQuery.data?.templates ?? null;
  const agentDefaultId = templatesQuery.data?.agentDefaultId ?? DEFAULT_LOCAL_TASK_TEMPLATE.id;
  const selectedTemplateId = localTaskTemplateStore((state) => state.selectedTemplateId);
  const setSelectedTemplateId = localTaskTemplateStore((state) => state.setSelectedTemplateId);

  const selectedId = useMemo(() => {
    if (!templates) return DEFAULT_LOCAL_TASK_TEMPLATE.id;
    const selected =
      templates.find((template) => template.id === selectedTemplateId) ??
      templates.find((template) => template.id === agentDefaultId);
    return selected?.id ?? DEFAULT_LOCAL_TASK_TEMPLATE.id;
  }, [agentDefaultId, selectedTemplateId, templates]);

  if (templates === null) {
    return <LoadingLine text={t("localTask.templates.loading")} />;
  }

  const handleChange = (templateId: string) => {
    const template = templates.find((candidate) => candidate.id === templateId);
    if (!template) return;
    setSelectedTemplateId(template.id);
    onDescriptionChange(template.content);
  };

  return (
    <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
      <FormControl size="small" sx={{ flex: 1, minWidth: 0 }}>
        <Select
          value={selectedId}
          disabled={disabled || templatesQuery.isFetching}
          onChange={(event) => handleChange(event.target.value)}
          inputProps={{ "aria-label": t("localTask.templates.select") }}
        >
          {templates.map((template) => (
            <MenuItem key={template.id} value={template.id}>
              {template.id === agentDefaultId
                ? t("localTask.templates.optionAgentDefault", { name: template.name })
                : template.name}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <Button
        size="small"
        color="inherit"
        startIcon={<LuSettings />}
        disabled={disabled}
        onClick={() => {
          onLeave();
          navigate(TASK_TEMPLATES_SETTINGS_ROUTE);
        }}
        sx={{ flexShrink: 0 }}
      >
        {t("localTask.templates.manage")}
      </Button>
    </Box>
  );
}
