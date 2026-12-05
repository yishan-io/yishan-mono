import { Box, TextField } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import { FieldLabel } from "@renderer/ui/common/FieldLabel";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type AgentFieldValues, AgentFields, FRONTMATTER_FIELDS, FRONTMATTER_KEYS } from "./AgentFields";
import { type AgentFrontmatterChanges, applyFrontmatterMetadata, replaceAgentBody } from "./agentDefinitionFrontmatter";

type CreateAgentDialogProps = {
  onClose: () => void;
  onCreated: () => void;
};

const NEW_AGENT: AgentFieldValues = {
  description: "",
  model: "",
  thinking: "",
  access: "",
  maxTurns: "",
  timeoutSeconds: "",
  tools: [],
  body: "",
};

/** Creates a user role from its fields. */
export function CreateAgentDialog({ onClose, onCreated }: CreateAgentDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [values, setValues] = useState(NEW_AGENT);
  const { mutate, isPending, error } = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      if (!name.trim()) throw new Error(t("settings.customize.agents.errors.nameRequired"));
      if (!values.body.trim()) throw new Error(t("settings.customize.agents.errors.contentRequired"));
      await daemonClient.call("agentSession.saveRole", {
        name: name.trim(),
        content: newRoleContent(name.trim(), values),
        create: true,
      });
    },
    onSuccess: () => {
      onCreated();
      onClose();
    },
  });

  return (
    <FormDialog
      open
      title={t("settings.customize.agents.dialogs.create.title")}
      error={error ? getErrorMessage(error) : null}
      submitLabel={t("settings.customize.agents.actions.create")}
      busy={isPending}
      maxWidth="md"
      onSubmit={mutate}
      onClose={onClose}
    >
      <Box>
        <FieldLabel>{t("settings.customize.agents.dialogs.create.nameLabel")}</FieldLabel>
        <TextField
          autoFocus
          fullWidth
          value={name}
          onChange={(event) => setName(event.target.value)}
          helperText={t("settings.customize.agents.dialogs.create.nameHelp")}
          slotProps={{ htmlInput: { "aria-label": t("settings.customize.agents.dialogs.create.nameLabel") } }}
        />
      </Box>
      <AgentFields values={values} onChange={(change) => setValues((current) => ({ ...current, ...change }))} />
    </FormDialog>
  );
}

/** A role file with the fields in its frontmatter and the prompt below. */
function newRoleContent(name: string, values: AgentFieldValues): string {
  const changes: AgentFrontmatterChanges = { tools: values.tools };
  for (const field of FRONTMATTER_FIELDS) changes[FRONTMATTER_KEYS[field]] = values[field];
  return replaceAgentBody(applyFrontmatterMetadata(`---\nname: ${name}\n---`, changes), values.body.trim());
}
