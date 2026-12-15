import { Badge, Button, Tooltip } from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuListChecks } from "react-icons/lu";

type Props = {
  /** Points that wait for the user's answer. */
  waiting: number;
  onOpen: () => void;
};

/** Opens the side panel at the chat's points, with how many wait for the user. */
export function PointsToggle({ waiting, onOpen }: Props) {
  const { t } = useTranslation();
  const label = t("agentChat.points.openPanel", { count: waiting });
  return (
    <Badge badgeContent={waiting} color="primary" invisible={waiting === 0}>
      <Tooltip title={label}>
        <Button
          size="small"
          variant="outlined"
          aria-label={label}
          onClick={onOpen}
          sx={{ minWidth: 0, px: 1, bgcolor: "background.paper", "&:hover": { bgcolor: "background.paper" } }}
        >
          <LuListChecks size={14} />
        </Button>
      </Tooltip>
    </Badge>
  );
}
