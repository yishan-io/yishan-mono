import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { FileViewerToolbar, type FileViewerToolbarProps } from "./FileViewerToolbar";

/** What every file preview needs to show its toolbar. */
export type FilePreviewProps = Pick<
  FileViewerToolbarProps,
  "path" | "onCopyPath" | "onOpenExternalApp" | "openExternalAppLabel"
>;

/** A file viewer: toolbar above content that fills the rest. */
export function FilePreview({ children, ...toolbar }: FileViewerToolbarProps & { children: ReactNode }) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", width: "100%", overflow: "hidden" }}>
      <FileViewerToolbar {...toolbar} />
      {children}
    </Box>
  );
}

type MessageProps = {
  icon: IconType;
  title: string;
  description: string;
  hint?: string;
};

/** Says in place of the content why a file cannot be shown. */
export function FilePreviewMessage({ icon: Icon, title, description, hint }: MessageProps) {
  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 1,
        px: 3,
        textAlign: "center",
      }}
    >
      <Icon size={88} color="currentColor" style={{ opacity: 0.32 }} />
      <Typography variant="h6">{title}</Typography>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {description}
      </Typography>
      {hint ? (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {hint}
        </Typography>
      ) : null}
    </Box>
  );
}
