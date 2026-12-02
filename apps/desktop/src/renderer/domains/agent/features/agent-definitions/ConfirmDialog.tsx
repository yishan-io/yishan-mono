import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

type ConfirmDialogProps = {
  titleKey: string;
  descriptionKey: string;
  confirmKey: string;
  name: string;
  confirmColor?: "error" | "warning";
  onClose: () => void;
  onConfirm: () => void;
};

export function ConfirmDialog({
  titleKey,
  descriptionKey,
  confirmKey,
  name,
  confirmColor = "error",
  onClose,
  onConfirm,
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{t(titleKey)}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2">{t(descriptionKey, { name })}</Typography>
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose}>
          {t("common.actions.cancel")}
        </Button>
        <Button color={confirmColor} variant="contained" onClick={onConfirm}>
          {t(confirmKey)}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
