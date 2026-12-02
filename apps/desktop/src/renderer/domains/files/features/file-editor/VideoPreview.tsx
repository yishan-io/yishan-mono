import { Box } from "@mui/material";
import { FilePreview, FilePreviewMessage, type FilePreviewProps } from "@renderer/ui/file/FilePreview";
import { getFileName } from "@shared/path/paths";
import { useState } from "react";
import { PiWarningThin } from "react-icons/pi";

/** Renders a centered video player with standard playback controls. */
export function VideoPreview({ dataUrl, ...toolbar }: FilePreviewProps & { dataUrl: string }) {
  const fileName = getFileName(toolbar.path);
  const [hasError, setHasError] = useState(false);

  return (
    <FilePreview {...toolbar}>
      {hasError ? (
        <FilePreviewMessage
          icon={PiWarningThin}
          title="Unable to play video"
          description={fileName}
          hint="The file may use an unsupported codec or be corrupted."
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
