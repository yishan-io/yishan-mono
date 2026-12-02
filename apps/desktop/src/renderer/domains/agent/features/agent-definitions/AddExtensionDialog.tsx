import { TextField, Typography } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";

type AddExtensionDialogProps = {
  onClose: () => void;
  onInstalled: () => void;
};

export function AddExtensionDialog({ onClose, onInstalled }: AddExtensionDialogProps) {
  const { t } = useTranslation();
  const [source, setSource] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleInstall = async () => {
    const trimmed = source.trim();
    if (!trimmed) {
      setError(t("settings.customize.extensions.errors.sourceRequired"));
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await daemonClient.call("customize.extensions.install", { source: trimmed });
      onInstalled();
      onClose();
    } catch (installError) {
      setError(getErrorMessage(installError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <FormDialog
      open
      title={t("settings.customize.extensions.dialogs.add.title")}
      error={error}
      submitLabel={t("settings.customize.extensions.dialogs.add.install")}
      busy={isSubmitting}
      onSubmit={() => void handleInstall()}
      onClose={onClose}
    >
      <Typography variant="body2" color="textSecondary">
        {t("settings.customize.extensions.dialogs.add.description")}
      </Typography>
      <TextField
        autoFocus
        fullWidth
        value={source}
        onChange={(event) => {
          setSource(event.target.value);
        }}
        placeholder={t("settings.customize.extensions.dialogs.add.placeholder")}
      />
    </FormDialog>
  );
}
