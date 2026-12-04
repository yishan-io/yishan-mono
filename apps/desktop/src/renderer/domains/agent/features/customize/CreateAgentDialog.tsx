import { Box, TextField } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import { FieldLabel } from "@renderer/ui/common/FieldLabel";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type AgentFieldValues, AgentFields } from "./AgentFields";

type CreateAgentDialogProps = {
  onClose: () => void;
  onCreated: () => void;
};

const NEW_AGENT: AgentFieldValues = { description: "", model: "", thinking: "medium", tools: [], body: "" };

export function CreateAgentDialog({ onClose, onCreated }: CreateAgentDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [values, setValues] = useState(NEW_AGENT);
  const { mutate, isPending, error } = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      if (!name.trim()) throw new Error(t("settings.customize.agents.errors.nameRequired"));
      if (!values.body.trim()) throw new Error(t("settings.customize.agents.errors.contentRequired"));
      await daemonClient.call("customize.agents.create", {
        name: name.trim(),
        description: values.description.trim(),
        content: values.body,
        model: values.model.trim(),
        thinking: values.thinking,
        tools: values.tools,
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
