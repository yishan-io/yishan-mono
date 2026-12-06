import { Alert } from "@mui/material";
import { MarkdownPreview } from "@renderer/domains/files";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ContentDialog } from "@renderer/ui/common/ContentDialog";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useLocalTaskDocument } from "../../hooks/useLocalTaskDetail";

type Props = {
  taskId: string;
  /** The document's file name, such as plan.md. */
  fileName: string;
  onClose: () => void;
};

/** One Task Context document, read through the daemon: task contexts live outside every workspace. */
export function ContextDocumentDialog({ taskId, fileName, onClose }: Props) {
  const documentQuery = useLocalTaskDocument(taskId, fileName.replace(/\.md$/, ""));

  return (
    // The preview fills its parent and scrolls inside, so the dialog needs a height of its own.
    <ContentDialog open title={fileName} fillHeight flush onClose={onClose}>
      {documentQuery.isError ? (
        <Alert severity="error" sx={{ m: 2 }}>
          {getErrorMessage(documentQuery.error)}
        </Alert>
      ) : documentQuery.data ? (
        <MarkdownPreview content={documentQuery.data.content} />
      ) : (
        <CenteredSpinner />
      )}
    </ContentDialog>
  );
}
