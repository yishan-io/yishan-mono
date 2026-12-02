import { Box, TextField } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { FieldLabel } from "@renderer/ui/common/FieldLabel";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AgentToolsEditor } from "./AgentToolsEditor";
import { ModelThinkingSelector } from "./ModelThinkingSelector";

type CreateAgentDialogProps = {
  onClose: () => void;
  onCreated: () => void;
};

export function CreateAgentDialog({ onClose, onCreated }: CreateAgentDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [model, setModel] = useState("");
  const [thinking, setThinking] = useState("medium");
  const [tools, setTools] = useState<string[]>([]);
  const [content, setContent] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    if (!name.trim()) {
      setError(t("settings.customize.agents.errors.nameRequired"));
      return;
    }
    if (!content.trim()) {
      setError(t("settings.customize.agents.errors.contentRequired"));
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const createdName = name.trim();
      await daemonClient.call("customize.agents.create", {
        name: createdName,
        description: description.trim(),
        content,
        model: model.trim(),
        thinking,
        tools,
      });
      onCreated();
      onClose();
    } catch (createError) {
      setError(getErrorMessage(createError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <FormDialog
      open
      title={t("settings.customize.agents.dialogs.create.title")}
      error={error}
      submitLabel={t("settings.customize.agents.actions.create")}
      busy={isSubmitting}
      maxWidth="md"
      onSubmit={() => void handleCreate()}
      onClose={onClose}
    >
      <Box>
        <FieldLabel>{t("settings.customize.agents.dialogs.create.nameLabel")}</FieldLabel>
        <TextField
          autoFocus
          fullWidth
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          helperText={t("settings.customize.agents.dialogs.create.nameHelp")}
          slotProps={{
            htmlInput: {
              "aria-label": t("settings.customize.agents.dialogs.create.nameLabel"),
            },
          }}
        />
      </Box>
      <Box>
        <FieldLabel>{t("settings.customize.agents.dialogs.create.descriptionLabel")}</FieldLabel>
        <TextField
          fullWidth
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
          }}
          slotProps={{
            htmlInput: {
              "aria-label": t("settings.customize.agents.dialogs.create.descriptionLabel"),
            },
          }}
        />
      </Box>
      <ModelThinkingSelector
        model={model}
        thinking={thinking}
        onModelChange={setModel}
        onThinkingChange={setThinking}
      />
      <Box>
        <FieldLabel>{t("settings.customize.agents.dialogs.toolsLabel")}</FieldLabel>
        <AgentToolsEditor
          tools={tools}
          onChange={(nextTools) => {
            setTools(nextTools);
          }}
        />
      </Box>
      <Box>
        <FieldLabel>{t("settings.customize.agents.dialogs.create.contentLabel")}</FieldLabel>
        <TextField
          multiline
          minRows={8}
          maxRows={16}
          fullWidth
          value={content}
          onChange={(event) => {
            setContent(event.target.value);
          }}
          placeholder={t("settings.customize.agents.dialogs.create.contentPlaceholder")}
          sx={{ fontFamily: MONO_FONT_FAMILY }}
          slotProps={{
            htmlInput: {
              "aria-label": t("settings.customize.agents.dialogs.create.contentLabel"),
            },
          }}
        />
      </Box>
    </FormDialog>
  );
}
