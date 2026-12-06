import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import { getFileIcon } from "@renderer/ui/file/fileIcons";
import { useTranslation } from "react-i18next";
import { LuClipboard, LuMousePointer2, LuX } from "react-icons/lu";

export type ComposerAttachment =
  | { kind: "file"; id: string; path: string; name: string; isDirectory: boolean }
  | { kind: "image"; id: string; name: string; mimeType: string; data?: string; error?: string }
  | { kind: "paste"; id: string; content: string; lineCount: number }
  /** An element picked on a browser page: `label` names it, `content` describes it for the agent. */
  | { kind: "element"; id: string; label: string; content: string };

type Props = {
  attachment: ComposerAttachment;
  onRemove: (id: string) => void;
};

const CHIP_SX = {
  display: "inline-flex",
  alignItems: "center",
  gap: 0.5,
  px: 0.75,
  py: 0.25,
  borderRadius: 1,
  border: "1px solid",
  borderColor: "divider",
  bgcolor: "action.hover",
  maxWidth: 240,
  cursor: "default",
  userSelect: "none",
} as const;

function truncate(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen)}…` : text;
}

/** A removable chip showing a file reference, pasted image, text block or page element. */
export function AttachmentBlock({ attachment, onRemove }: Props) {
  const { t } = useTranslation();

  if (attachment.kind === "file") {
    const icon = getFileIcon(attachment.path, attachment.isDirectory);
    return (
      <Tooltip title={attachment.path} placement="top">
        <Box sx={CHIP_SX}>
          <Box component="img" src={icon} alt="" sx={{ width: 14, height: 14, flexShrink: 0 }} />
          <Typography variant="caption" noWrap sx={{ maxWidth: 160, lineHeight: 1.4, color: "text.secondary" }}>
            {attachment.name}
          </Typography>
          <IconButton
            size="small"
            onClick={() => onRemove(attachment.id)}
            aria-label={t("agentChat.attachment.removeFile")}
            sx={{ p: 0, ml: 0.25, color: "text.disabled", "&:hover": { color: "text.secondary" } }}
          >
            <LuX size={12} />
          </IconButton>
        </Box>
      </Tooltip>
    );
  }

  if (attachment.kind === "image") {
    return (
      <Box sx={CHIP_SX}>
        {attachment.data ? (
          <Box
            component="img"
            src={`data:${attachment.mimeType};base64,${attachment.data}`}
            alt={attachment.name}
            sx={{ width: 64, height: 64, objectFit: "contain" }}
          />
        ) : (
          <Typography variant="caption" role={attachment.error ? "alert" : "status"}>
            {attachment.error ?? t("agentChat.attachment.reading", { name: attachment.name })}
          </Typography>
        )}
        <IconButton
          size="small"
          onClick={() => onRemove(attachment.id)}
          aria-label={t("agentChat.attachment.removeImage")}
        >
          <LuX size={12} />
        </IconButton>
      </Box>
    );
  }

  const tooltipText = truncate(attachment.content, 500);
  const isElement = attachment.kind === "element";

  return (
    <Tooltip
      title={
        <Box component="pre" sx={{ m: 0, whiteSpace: "pre-wrap", fontSize: "0.7rem" }}>
          {tooltipText}
        </Box>
      }
      placement="top"
    >
      <Box sx={CHIP_SX}>
        {isElement ? (
          <LuMousePointer2 size={14} style={{ flexShrink: 0, opacity: 0.7 }} />
        ) : (
          <LuClipboard size={14} style={{ flexShrink: 0, opacity: 0.7 }} />
        )}
        <Typography variant="caption" noWrap sx={{ maxWidth: 180, lineHeight: 1.4, color: "text.secondary" }}>
          {isElement ? attachment.label : t("agentChat.attachment.pastedLines", { lines: attachment.lineCount })}
        </Typography>
        <IconButton
          size="small"
          onClick={() => onRemove(attachment.id)}
          aria-label={t(isElement ? "agentChat.attachment.removeElement" : "agentChat.attachment.removeText")}
          sx={{ p: 0, ml: 0.25, color: "text.disabled", "&:hover": { color: "text.secondary" } }}
        >
          <LuX size={12} />
        </IconButton>
      </Box>
    </Tooltip>
  );
}
