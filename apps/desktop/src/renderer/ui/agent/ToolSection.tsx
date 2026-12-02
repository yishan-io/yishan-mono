import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

type SectionProps = {
  label: string;
  testId?: string;
  children: ReactNode;
};

/** One labelled block of a tool card's details. */
export function ToolSection({ label, testId, children }: SectionProps) {
  return (
    <Box data-testid={testId} sx={{ px: 1.5, py: 1, borderTop: 1, borderColor: "divider" }}>
      <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 0.5 }}>
        {label}
      </Typography>
      {children}
    </Box>
  );
}

const CODE_TEXT_SX = { fontFamily: "monospace", fontSize: "0.75rem", whiteSpace: "pre-wrap", m: 0 } as const;

type TextProps = {
  children: ReactNode;
  isError?: boolean;
  /** Scrolls text taller than this many pixels. */
  maxHeight?: number;
};

/** Preformatted text of a tool call. */
export function ToolText({ children, isError = false, maxHeight }: TextProps) {
  return (
    <Typography
      variant="body2"
      component="pre"
      sx={{
        ...CODE_TEXT_SX,
        maxHeight,
        overflow: maxHeight ? "auto" : undefined,
        color: isError ? "error.main" : undefined,
      }}
    >
      {children}
    </Typography>
  );
}

type OutputProps = {
  text: string;
  isError: boolean;
  label?: string;
  testId?: string;
  /** Shown in place of the plain text. */
  children?: ReactNode;
};

/** A tool's result; nothing while there is none. */
export function ToolOutput({ text, isError, label, testId, children }: OutputProps) {
  const { t } = useTranslation();
  const shownLabel = label ?? t("agentChat.toolCard.labels.output");

  if (!text && !children) {
    return null;
  }

  return (
    <ToolSection label={isError ? `${shownLabel} ${t("agentChat.toolCard.error")}` : shownLabel} testId={testId}>
      {children ?? (
        <ToolText isError={isError} maxHeight={200}>
          {text}
        </ToolText>
      )}
    </ToolSection>
  );
}

/** A tool call's arguments as name and value pairs. */
export function ToolArguments({ entries }: { entries: [string, string][] }) {
  return (
    <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: 0.5 }}>
      {entries.map(([name, value]) => (
        <Box key={name} sx={{ display: "contents" }}>
          <Typography component="dt" variant="body2" sx={{ ...CODE_TEXT_SX, color: "text.secondary", pr: 1 }}>
            {name}
          </Typography>
          <Typography component="dd" variant="body2" sx={{ ...CODE_TEXT_SX, wordBreak: "break-word" }}>
            {value}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}
