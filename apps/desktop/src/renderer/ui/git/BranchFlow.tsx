import { Box, Typography } from "@mui/material";
import { LuArrowRight, LuGitBranch } from "react-icons/lu";

type Props = {
  head: string;
  base: string;
};

/** A pull request's branches as one line of text: "⑂ head → base". The head shortens first; the base stays whole. */
export function BranchFlow({ head, base }: Props) {
  return (
    <Typography
      variant="caption"
      component="div"
      title={`${head} → ${base}`}
      sx={{ display: "flex", alignItems: "center", gap: 0.5, minWidth: 0, color: "text.secondary" }}
    >
      <LuGitBranch size={12} style={{ flexShrink: 0 }} />
      <Box component="span" sx={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {head}
      </Box>
      <LuArrowRight size={12} style={{ flexShrink: 0 }} />
      <Box component="span" sx={{ flexShrink: 0, whiteSpace: "nowrap" }}>
        {base}
      </Box>
    </Typography>
  );
}
