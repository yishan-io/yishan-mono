import { Box, Typography } from "@mui/material";
import { getFileName } from "@shared/path/paths";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PiMusicNotesThin, PiWarningThin } from "react-icons/pi";
import { FilePreview, FilePreviewMessage, type FilePreviewProps } from "./FilePreview";

/** Renders an audio player with a waveform placeholder and standard playback controls. */
export function AudioPreview({ dataUrl, ...toolbar }: FilePreviewProps & { dataUrl: string }) {
  const { t } = useTranslation();

  const fileName = getFileName(toolbar.path);
  const [hasError, setHasError] = useState(false);

  return (
    <FilePreview {...toolbar}>
      {hasError ? (
        <FilePreviewMessage
          icon={PiWarningThin}
          title={t("files.preview.unableAudio")}
          description={fileName}
          hint={t("files.preview.codecHint")}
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
