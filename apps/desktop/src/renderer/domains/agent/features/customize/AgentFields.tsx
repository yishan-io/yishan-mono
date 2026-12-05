import { Box, MenuItem, TextField } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { FieldLabel } from "@renderer/ui/common/FieldLabel";
import { useTranslation } from "react-i18next";
import { AgentLimitFields } from "./AgentLimitFields";
import { AgentToolsEditor } from "./AgentToolsEditor";
import { ModelThinkingSelector } from "./ModelThinkingSelector";
import type { AgentFrontmatterChanges } from "./agentDefinitionFrontmatter";

/** What a role holds besides its name. */
export type AgentFieldValues = {
  description: string;
  model: string;
  thinking: string;
  /** "read" or "write"; empty infers it from the tools. */
  access: string;
  /** The run's limits, as positive whole numbers; empty is no limit. */
  maxTurns: string;
  timeoutSeconds: string;
  tools: string[];
  /** The prompt, without the frontmatter the other fields are kept in. */
  body: string;
};

type AgentFieldsProps = {
  values: AgentFieldValues;
  onChange: (change: Partial<AgentFieldValues>) => void;
};

const ACCESS_OPTIONS = ["", "read", "write"] as const;

/** The frontmatter key of each field kept in the frontmatter as one line. */
export const FRONTMATTER_KEYS = {
  description: "description",
  model: "model",
  thinking: "thinking",
  access: "access",
  maxTurns: "max_turns",
  timeoutSeconds: "timeout_seconds",
} as const satisfies Partial<Record<keyof AgentFieldValues, keyof AgentFrontmatterChanges>>;

/** The fields FRONTMATTER_KEYS maps. */
export const FRONTMATTER_FIELDS = Object.keys(FRONTMATTER_KEYS) as (keyof typeof FRONTMATTER_KEYS)[];

/** The fields of a role, shared by the create and edit dialogs. */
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
        <FieldLabel>{t("settings.customize.agents.dialogs.accessLabel")}</FieldLabel>
        <TextField
          select
          fullWidth
          size="small"
          value={values.access}
          onChange={(event) => onChange({ access: event.target.value })}
          helperText={t("settings.customize.agents.dialogs.accessHelp")}
          slotProps={{
            htmlInput: { "aria-label": t("settings.customize.agents.dialogs.accessLabel") },
            select: { displayEmpty: true },
          }}
        >
          {ACCESS_OPTIONS.map((access) => (
            <MenuItem key={access} value={access}>
              {t(`settings.customize.agents.access.${access || "inferred"}`)}
            </MenuItem>
          ))}
        </TextField>
      </Box>
      <AgentLimitFields
        maxTurns={values.maxTurns}
        timeoutSeconds={values.timeoutSeconds}
        onChange={(change) => onChange(change)}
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
