import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from "@mui/material";
import { call } from "@renderer/rpc";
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
      await call("customize.extensions.install", { source: trimmed });
      onInstalled();
      onClose();
    } catch (installError) {
      setError(getErrorMessage(installError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open onClose={isSubmitting ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("settings.customize.extensions.dialogs.add.title")}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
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
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              void handleInstall();
            }
          }}
        />
        {error ? (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {error}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose} disabled={isSubmitting}>
          {t("common.actions.cancel")}
        </Button>
        <Button disabled={isSubmitting} onClick={() => void handleInstall()}>
          {t("settings.customize.extensions.dialogs.add.install")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
