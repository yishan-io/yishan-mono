import { Box, Tooltip } from "@mui/material";
import { LuBadgeCheck, LuUser } from "react-icons/lu";

type Props = {
  official: boolean;
  label: string;
};

/** Marks an item as official or as the user's own. */
export function OriginBadge({ official, label }: Props) {
  return (
    <Tooltip title={label}>
      <Box component="span" sx={{ display: "inline-flex", color: official ? "primary.main" : "text.secondary" }}>
        {official ? <LuBadgeCheck size={16} /> : <LuUser size={16} />}
      </Box>
    </Tooltip>
  );
}
