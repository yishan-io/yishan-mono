import { TextField, Typography } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";

type AddSkillDialogProps = {
  onClose: () => void;
  onAdded: () => void;
};

export function AddSkillDialog({ onClose, onAdded }: AddSkillDialogProps) {
  const { t } = useTranslation();
  const [source, setSource] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAdd = async () => {
    const trimmed = source.trim();
    if (!trimmed) {
      setError(t("settings.skills.errors.sourceRequired"));
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await daemonClient.call("skill.add", { source: trimmed });
      onAdded();
      onClose();
    } catch (addError) {
      setError(getErrorMessage(addError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <FormDialog
      open
      title={t("settings.skills.dialogs.add.title")}
      error={error}
      submitLabel={t("settings.skills.dialogs.add.install")}
      busy={isSubmitting}
      onSubmit={() => void handleAdd()}
      onClose={onClose}
    >
      <Typography variant="body2" color="textSecondary">
        {t("settings.skills.dialogs.add.description")}
      </Typography>
      <TextField
        autoFocus
        fullWidth
        value={source}
        onChange={(event) => {
          setSource(event.target.value);
        }}
        placeholder={t("settings.skills.dialogs.add.placeholder")}
      />
    </FormDialog>
  );
}
