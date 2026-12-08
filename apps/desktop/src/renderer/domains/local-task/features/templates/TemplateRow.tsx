import { Box, Button, Chip, Typography } from "@mui/material";
import { RowActionsMenu } from "@renderer/ui/common/RowActionsMenu";
import type { Template } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { isBuiltInTemplate } from "./templateCollection";

type Props = {
  template: Template;
  isAgentDefault: boolean;
  disabled: boolean;
  onOpen: () => void;
  onSetAgentDefault: () => void;
  onDelete: () => void;
};

/** One task template in the settings list: its name, agent-default state and actions. */
export function TemplateRow({ template, isAgentDefault, disabled, onOpen, onSetAgentDefault, onDelete }: Props) {
  const { t } = useTranslation();
  const isBuiltIn = isBuiltInTemplate(template.id);

  return (
    <Box
      component="li"
      aria-label={template.name}
      sx={{ display: "flex", alignItems: "center", gap: 1, minHeight: 44, py: 0.5 }}
    >
      <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
        {template.name}
      </Typography>
      {isBuiltIn ? <Chip size="small" variant="outlined" label={t("localTask.templates.builtIn")} /> : null}
      {isAgentDefault ? (
        <Chip size="small" color="primary" variant="outlined" label={t("localTask.templates.agentDefault")} />
      ) : (
        <Button size="small" color="inherit" disabled={disabled} onClick={onSetAgentDefault}>
          {t("localTask.templates.setAgentDefault")}
        </Button>
      )}
      <Button size="small" disabled={disabled && !isBuiltIn} onClick={onOpen}>
        {isBuiltIn ? t("localTask.templates.view") : t("localTask.templates.edit")}
      </Button>
      {isBuiltIn ? (
        // Keeps the actions of every row aligned.
        <Box sx={{ width: 28, flexShrink: 0 }} />
      ) : (
        <RowActionsMenu
          disabled={disabled}
          items={[{ key: "delete", label: t("localTask.templates.delete"), destructive: true, onClick: onDelete }]}
        />
      )}
    </Box>
  );
}
