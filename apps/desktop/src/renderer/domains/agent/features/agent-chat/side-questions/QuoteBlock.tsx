import { Box, Typography } from "@mui/material";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { quotedLines } from "./sideQuestions";

/** The quoted text a side question is about, cut after a few lines, under its file and lines for a diff. */
export function QuoteBlock({ quote }: { quote: SideQuestionQuote }) {
  const lines = quotedLines(quote);
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, minWidth: 0 }}>
      {lines ? (
        <Typography variant="caption" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
          {lines}
        </Typography>
      ) : null}
      <Typography
        variant="caption"
        color="textSecondary"
        component="blockquote"
        title={quote.text}
        sx={{
          m: 0,
          pl: 1,
          borderLeft: 2,
          borderColor: "divider",
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          // Diff lines keep their indentation and their +/- column.
          fontFamily: lines ? MONO_FONT_FAMILY : undefined,
          display: "-webkit-box",
          WebkitBoxOrient: "vertical",
          WebkitLineClamp: 4,
          overflow: "hidden",
        }}
      >
        {quote.text}
      </Typography>
    </Box>
  );
}
