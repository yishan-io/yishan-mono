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

/** A 22px chip; its ✕ shows while the chip is hovered or focused. */
const CHIP_SX = {
  display: "inline-flex",
  alignItems: "center",
  gap: 0.5,
  height: 22,
  pl: 0.5,
  pr: 0.75,
  borderRadius: 1,
  bgcolor: "action.hover",
  color: "text.secondary",
  maxWidth: 240,
  cursor: "default",
  userSelect: "none",
  "& .attachment-remove": { opacity: 0 },
  "&:hover .attachment-remove, &:focus-within .attachment-remove": { opacity: 1 },
} as const;

const REMOVE_SX = { p: 0, ml: 0.25, color: "text.disabled", "&:hover": { color: "text.secondary" } } as const;
const LABEL_SX = { lineHeight: 1.4, color: "inherit" } as const;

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
          <Typography variant="caption" noWrap sx={{ ...LABEL_SX, maxWidth: 160 }}>
            {attachment.name}
          </Typography>
          <IconButton
            size="small"
            onClick={() => onRemove(attachment.id)}
            aria-label={t("agentChat.attachment.removeFile")}
            className="attachment-remove"
            sx={REMOVE_SX}
          >
            <LuX size={12} />
          </IconButton>
        </Box>
      </Tooltip>
    );
  }

  if (attachment.kind === "image") {
    const unreadable = Boolean(attachment.error);
    return (
      <Box sx={{ ...CHIP_SX, ...(unreadable ? { color: "error.main" } : {}) }} title={attachment.name}>
        {attachment.data ? (
          <Box
            component="img"
            src={`data:${attachment.mimeType};base64,${attachment.data}`}
            alt={attachment.name}
            sx={{ width: 16, height: 16, borderRadius: 0.5, objectFit: "cover", flexShrink: 0 }}
          />
        ) : null}
        <Typography
          variant="caption"
          noWrap
          role={attachment.data ? undefined : unreadable ? "alert" : "status"}
          sx={{ ...LABEL_SX, maxWidth: 180 }}
        >
          {attachment.data
            ? attachment.name
            : (attachment.error ?? t("agentChat.attachment.reading", { name: attachment.name }))}
        </Typography>
        <IconButton
          size="small"
          onClick={() => onRemove(attachment.id)}
          aria-label={t("agentChat.attachment.removeImage")}
          className="attachment-remove"
          sx={REMOVE_SX}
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
        <Typography variant="caption" noWrap sx={{ ...LABEL_SX, maxWidth: 180 }}>
          {isElement ? attachment.label : t("agentChat.attachment.pastedLines", { lines: attachment.lineCount })}
        </Typography>
        <IconButton
          size="small"
          onClick={() => onRemove(attachment.id)}
          aria-label={t(isElement ? "agentChat.attachment.removeElement" : "agentChat.attachment.removeText")}
          className="attachment-remove"
          sx={REMOVE_SX}
        >
          <LuX size={12} />
        </IconButton>
      </Box>
    </Tooltip>
  );
}
