import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

type ToolResultMessageContentProps = {
  toolName: string;
  text: string;
  isError: boolean;
};

/** Renders a standalone tool result message when it is not merged into a tool-call card. */
export function ToolResultMessageContent({ toolName, text, isError }: ToolResultMessageContentProps) {
  const { t } = useTranslation();
  return (
    <Box>
      <Typography
        variant="caption"
        sx={{
          color: "text.secondary",
          fontWeight: 600,
        }}
      >
        {toolName}
        {isError ? ` ${t("agentChat.toolCard.error")}` : ""}
      </Typography>
      <Typography
        variant="body2"
        sx={{
          whiteSpace: "pre-wrap",
          overflowWrap: "break-word",
          mt: 0.5,
          color: isError ? "error.main" : undefined,
        }}
      >
        {text}
      </Typography>
    </Box>
  );
}
