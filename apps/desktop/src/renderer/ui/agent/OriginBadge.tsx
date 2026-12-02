import { Box, Tooltip } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuBadgeCheck, LuUser } from "react-icons/lu";

type Props = {
  official: boolean;
};

/** Marks an item as official or as the user's own. */
export function OriginBadge({ official }: Props) {
  const { t } = useTranslation();

  return (
    <Tooltip title={t(official ? "common.origin.official" : "common.origin.user")}>
      <Box component="span" sx={{ display: "inline-flex", color: official ? "primary.main" : "text.secondary" }}>
        {official ? <LuBadgeCheck size={16} /> : <LuUser size={16} />}
      </Box>
    </Tooltip>
  );
}
