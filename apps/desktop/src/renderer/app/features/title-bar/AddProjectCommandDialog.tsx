import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

type AddProjectCommandDialogProps = {
  open: boolean;
  isSaving: boolean;
  commandNameValue: string;
  commandLineValue: string;
  errorMessage: string;
  onClose: () => void;
  onNameChange: (value: string) => void;
  onCommandChange: (value: string) => void;
  onSubmit: () => void;
  isSubmitDisabled: boolean;
  cancelLabel: string;
};

export function AddProjectCommandDialog({
  open,
  isSaving,
  commandNameValue,
  commandLineValue,
  errorMessage,
  onClose,
  onNameChange,
  onCommandChange,
  onSubmit,
  isSubmitDisabled,
  cancelLabel,
}: AddProjectCommandDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={isSaving ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t("project.commands.dialogTitle")}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          label={t("project.commands.nameLabel")}
          value={commandNameValue}
          disabled={isSaving}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder={t("project.commands.namePlaceholder")}
          sx={{ mt: 0.5 }}
        />
        <TextField
          fullWidth
          label={t("project.commands.commandLabel")}
          value={commandLineValue}
          disabled={isSaving}
          onChange={(event) => onCommandChange(event.target.value)}
          placeholder={t("project.commands.commandPlaceholder")}
          sx={{ mt: 1.5 }}
        />
        {errorMessage ? (
          <Typography variant="caption" color="error" sx={{ display: "block", mt: 1 }}>
            {errorMessage}
          </Typography>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={isSaving}>
          {cancelLabel}
        </Button>
        <Button variant="contained" onClick={onSubmit} disabled={isSubmitDisabled}>
          {t("project.commands.submit")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
