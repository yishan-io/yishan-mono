import { Box, TextField } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { FieldLabel } from "@renderer/ui/common/FieldLabel";
import { useTranslation } from "react-i18next";
import { AgentToolsEditor } from "./AgentToolsEditor";
import { ModelThinkingSelector } from "./ModelThinkingSelector";

/** What an agent definition holds besides its name. */
export type AgentFieldValues = {
  description: string;
  model: string;
  thinking: string;
  tools: string[];
  /** The prompt, without the frontmatter the other fields are kept in. */
  body: string;
};

type AgentFieldsProps = {
  values: AgentFieldValues;
  onChange: (change: Partial<AgentFieldValues>) => void;
};

/** The fields of an agent definition, shared by the create and edit dialogs. */
export function AgentFields({ values, onChange }: AgentFieldsProps) {
  const { t } = useTranslation();

  return (
    <>
      <Box>
        <FieldLabel>{t("settings.customize.agents.dialogs.descriptionLabel")}</FieldLabel>
        <TextField
          multiline
          minRows={2}
          maxRows={4}
          fullWidth
          value={values.description}
          onChange={(event) => onChange({ description: event.target.value })}
          slotProps={{ htmlInput: { "aria-label": t("settings.customize.agents.dialogs.descriptionLabel") } }}
        />
      </Box>
      <ModelThinkingSelector
        model={values.model}
        thinking={values.thinking}
        onModelChange={(model) => onChange({ model })}
        onThinkingChange={(thinking) => onChange({ thinking })}
      />
      <Box>
        <FieldLabel>{t("settings.customize.agents.dialogs.toolsLabel")}</FieldLabel>
        <AgentToolsEditor tools={values.tools} onChange={(tools) => onChange({ tools })} />
      </Box>
      <Box>
        <FieldLabel>{t("settings.customize.agents.dialogs.contentLabel")}</FieldLabel>
        <TextField
          multiline
          minRows={8}
          maxRows={16}
          fullWidth
          value={values.body}
          onChange={(event) => onChange({ body: event.target.value })}
          placeholder={t("settings.customize.agents.dialogs.contentPlaceholder")}
          sx={{ fontFamily: MONO_FONT_FAMILY }}
          slotProps={{ htmlInput: { "aria-label": t("settings.customize.agents.dialogs.contentLabel") } }}
        />
      </Box>
    </>
  );
}
