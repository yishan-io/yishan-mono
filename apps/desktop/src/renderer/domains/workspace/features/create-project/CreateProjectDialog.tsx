import { Dialog, DialogContent, DialogTitle } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CreateProjectForm } from "./CreateProjectForm";

type CreateProjectDialogProps = {
  open: boolean;
  onClose: () => void;
};

export function CreateProjectDialog({ open, onClose }: CreateProjectDialogProps) {
  const { t } = useTranslation();
  const [isCreating, setIsCreating] = useState(false);
  useDialogRegistration(open);

  return (
    <Dialog open={open} onClose={isCreating ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t("project.actions.addRepository")}</DialogTitle>
      <DialogContent sx={{ pb: 2.5 }}>
        <CreateProjectForm onCreated={onClose} onCancel={onClose} onBusyChange={setIsCreating} />
      </DialogContent>
    </Dialog>
  );
}
