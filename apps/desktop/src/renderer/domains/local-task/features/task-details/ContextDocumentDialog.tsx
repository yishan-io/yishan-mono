import { Alert, Dialog, DialogContent, DialogTitle, IconButton } from "@mui/material";
import { MarkdownPreview } from "@renderer/domains/files";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useTranslation } from "react-i18next";
import { PiXBold } from "react-icons/pi";
import { useLocalTaskDocument } from "../../hooks/useLocalTaskDetail";

const DIALOG_SIZE = { xs: "100%", sm: 900 };

type Props = {
  taskId: string;
  /** The document's file name, such as plan.md. */
  fileName: string;
  onClose: () => void;
};

/** One Task Context document, read through the daemon: task contexts live outside every workspace. */
export function ContextDocumentDialog({ taskId, fileName, onClose }: Props) {
  const { t } = useTranslation();
  const documentQuery = useLocalTaskDocument(taskId, fileName.replace(/\.md$/, ""));

  return (
    // The preview fills its parent and scrolls inside, so the dialog needs a height of its own.
    <Dialog
      open
      onClose={onClose}
      maxWidth={false}
      fullWidth
      sx={{ "& .MuiDialog-paper": { maxWidth: DIALOG_SIZE, height: "85vh" } }}
    >
      <DialogTitle
        variant="subtitle1"
        sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1, pl: 2, pr: 1 }}
      >
        {fileName}
        <IconButton size="small" onClick={onClose} aria-label={t("common.actions.close")}>
          <PiXBold size={14} />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ display: "flex", flexDirection: "column", minHeight: 0, p: 0 }}>
        {documentQuery.isError ? (
          <Alert severity="error" sx={{ m: 2 }}>
            {getErrorMessage(documentQuery.error)}
          </Alert>
        ) : documentQuery.data ? (
          <MarkdownPreview content={documentQuery.data.content} />
        ) : (
          <CenteredSpinner />
        )}
      </DialogContent>
    </Dialog>
  );
}
