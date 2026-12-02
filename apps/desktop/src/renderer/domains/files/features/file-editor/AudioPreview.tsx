import { Box, Typography } from "@mui/material";
import { FilePreview, FilePreviewMessage, type FilePreviewProps } from "@renderer/ui/file/FilePreview";
import { getFileName } from "@shared/path/paths";
import { useState } from "react";
import { PiMusicNotesThin, PiWarningThin } from "react-icons/pi";

/** Renders an audio player with a waveform placeholder and standard playback controls. */
export function AudioPreview({ dataUrl, ...toolbar }: FilePreviewProps & { dataUrl: string }) {
  const fileName = getFileName(toolbar.path);
  const [hasError, setHasError] = useState(false);

  return (
    <FilePreview {...toolbar}>
      {hasError ? (
        <FilePreviewMessage
          icon={PiWarningThin}
          title="Unable to play audio"
          description={fileName}
          hint="The file may use an unsupported codec or be corrupted."
        />
      ) : (
        <Box
          sx={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 3,
            px: 3,
          }}
        >
          <PiMusicNotesThin size={88} color="currentColor" style={{ opacity: 0.32 }} />
          <Typography variant="body2" sx={{ color: "text.secondary", textAlign: "center" }}>
            {fileName}
          </Typography>
          <Box
            component="audio"
            src={dataUrl}
            controls
            preload="metadata"
            aria-label={fileName}
            onError={() => setHasError(true)}
            sx={{
              width: "100%",
              maxWidth: 480,
            }}
          />
        </Box>
      )}
    </FilePreview>
  );
}
