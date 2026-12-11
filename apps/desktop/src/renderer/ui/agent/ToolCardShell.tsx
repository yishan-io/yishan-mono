import { Box } from "@mui/material";
import type { Theme } from "@mui/material/styles";
import { COLOR_PRIMITIVES } from "@yishan-io/design-tokens";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuCircleAlert } from "react-icons/lu";

const TOOL_CARD_DARK_BACKGROUND = COLOR_PRIMITIVES.neutral.gray950;

const TOOL_CARD_PANEL_SX = {
  px: 1.5,
  py: 1,
  bgcolor: (theme: Theme) => (theme.palette.mode === "dark" ? TOOL_CARD_DARK_BACKGROUND : "action.hover"),
};

/** Shared shell around one tool-call card. */
export function ToolCardShell({
  children,
  isError,
  outlined = false,
}: {
  children: ReactNode;
  isError: boolean;
  outlined?: boolean;
}) {
  return (
    <Box
      sx={{
        mb: 0.5,
        border: outlined ? 1 : 0,
        // a failed call keeps a red edge, so it stands out while closed
        borderLeft: isError ? 3 : undefined,
        borderLeftStyle: isError ? "solid" : undefined,
        borderColor: isError ? "error.main" : "divider",
        borderRadius: 1,
        overflow: "hidden",
      }}
    >
      {children}
    </Box>
  );
}

/** The icon a failed call's summary row ends with; its name says it failed. */
export function ToolFailedMark() {
  const { t } = useTranslation();
  return (
    <Box
      component="span"
      role="img"
      aria-label={t("agentChat.toolCard.failed")}
      data-testid="tool-failed-mark"
      sx={{ display: "inline-flex", alignItems: "center", flexShrink: 0, color: "error.main" }}
    >
      <LuCircleAlert size={14} />
    </Box>
  );
}

/** Shared body panel used for compact tool summaries. */
export function ToolSummaryPanel({ children }: { children: ReactNode }) {
  return <Box sx={TOOL_CARD_PANEL_SX}>{children}</Box>;
}
