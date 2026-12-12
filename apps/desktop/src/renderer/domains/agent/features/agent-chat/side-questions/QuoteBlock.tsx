import { Typography } from "@mui/material";

/** The quoted text a side question is about, cut after a few lines. */
export function QuoteBlock({ text }: { text: string }) {
  return (
    <Typography
      variant="caption"
      color="textSecondary"
      component="blockquote"
      title={text}
      sx={{
        m: 0,
        pl: 1,
        borderLeft: 2,
        borderColor: "divider",
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
        display: "-webkit-box",
        WebkitBoxOrient: "vertical",
        WebkitLineClamp: 4,
        overflow: "hidden",
      }}
    >
      {text}
    </Typography>
  );
}
