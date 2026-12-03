import { Dialog, DialogContent, DialogTitle } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CreateProjectFormView } from "./CreateProjectFormView";

type CreateProjectDialogViewProps = {
  open: boolean;
  onClose: () => void;
};

export function CreateProjectDialogView({ open, onClose }: CreateProjectDialogViewProps) {
  const { t } = useTranslation();
  const [isCreating, setIsCreating] = useState(false);
  useDialogRegistration(open);

  return (
    <Dialog open={open} onClose={isCreating ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t("project.actions.addRepository")}</DialogTitle>
      <DialogContent sx={{ pb: 2.5 }}>
        <CreateProjectFormView onCreated={onClose} onCancel={onClose} onBusyChange={setIsCreating} />
      </DialogContent>
    </Dialog>
  );
}
