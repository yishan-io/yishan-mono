import { Box, Collapse, IconButton, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";

type Props = {
  text: string;
  /** Text of the closed block; null shows none. */
  summary: string | null;
  hasDetails: boolean;
  isStreaming: boolean;
};

/** Renders one assistant thinking block with summary-first disclosure. */
export function ThinkingBlock({
  text: thinking,
  summary: visibleText,
  hasDetails: hasExpandableDetails,
  isStreaming,
}: Props) {
  const { t } = useTranslation();

  const [open, setOpen] = useState(false);

  return (
    <Box sx={{ mb: 0.5 }}>
      <Box
        onClick={() => {
          if (hasExpandableDetails) {
            setOpen(!open);
          }
        }}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          cursor: hasExpandableDetails ? "pointer" : "default",
          py: 0.25,
        }}
      >
        <Typography
          variant="caption"
          sx={{
            color: "text.disabled",
            flexShrink: 0,
          }}
        >
          {t(isStreaming ? "agentChat.thinking.active" : "agentChat.thinking.done")}
        </Typography>
        {visibleText ? (
          <Typography
            variant="body2"
            noWrap
            sx={{
              minWidth: 0,
              flex: 1,
              overflow: "hidden",
              textOverflow: "ellipsis",
              color: "text.disabled",
              fontStyle: "italic",
            }}
          >
            {visibleText}
          </Typography>
        ) : null}
        {hasExpandableDetails ? (
          <IconButton
            aria-expanded={open}
            aria-label={t("agentChat.thinking.toggle")}
            sx={{ width: 20, height: 20, flexShrink: 0, color: "text.secondary" }}
          >
            {open ? (
              <LuChevronDown data-testid="thinking-chevron-down" size={14} />
            ) : (
              <LuChevronRight data-testid="thinking-chevron-right" size={14} />
            )}
          </IconButton>
        ) : null}
      </Box>
      {hasExpandableDetails ? (
        <Collapse in={open}>
          <Typography
            variant="body2"
            sx={{
              whiteSpace: "pre-wrap",
              overflowWrap: "break-word",
              px: 1,
              py: 0.5,
              color: "text.disabled",
              fontStyle: "italic",
            }}
          >
            {thinking}
          </Typography>
        </Collapse>
      ) : null}
    </Box>
  );
}
