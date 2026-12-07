import { Box } from "@mui/material";
import { getFileName } from "@shared/path/paths";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuTriangleAlert } from "react-icons/lu";
import { FilePreview, FilePreviewMessage, type FilePreviewProps } from "./FilePreview";

/** Renders a centered video player with standard playback controls. */
export function VideoPreview({ dataUrl, ...toolbar }: FilePreviewProps & { dataUrl: string }) {
  const { t } = useTranslation();

  const fileName = getFileName(toolbar.path);
  const [hasError, setHasError] = useState(false);

  return (
    <FilePreview {...toolbar}>
      {hasError ? (
        <FilePreviewMessage
          icon={LuTriangleAlert}
          title={t("files.preview.unableVideo")}
          description={fileName}
          hint={t("files.preview.codecHint")}
        />
      ) : (
        <Box
          sx={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "auto",
            p: 2,
            bgcolor: "#000",
          }}
        >
          <Box
            component="video"
            src={dataUrl}
            controls
            preload="metadata"
            aria-label={fileName}
            onError={() => setHasError(true)}
            sx={{
              maxWidth: "100%",
              maxHeight: "100%",
              objectFit: "contain",
            }}
          />
        </Box>
      )}
    </FilePreview>
  );
}
