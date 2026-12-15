import { Box, ButtonBase, Typography } from "@mui/material";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import type { ConversationPoint } from "@yishan-io/core/daemon/generated";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { stateLabelKey } from "./points";

type Props = {
  point: ConversationPoint;
  /** Scrolls the chat to the message the point comes from. */
  onShow: (point: ConversationPoint) => void;
  /** The point's one action: dismiss it, or show it again. */
  action: { label: string; icon: ReactNode; onClick: (point: ConversationPoint) => void };
};

/** One point: what it is and where it stands; a click shows where the chat said so. */
export function PointRow({ point, onShow, action }: Props) {
  const { t } = useTranslation();
  const stateKey = stateLabelKey(point);
  const fact = point.fact;

  return (
    <Box
      data-testid="conversation-point"
      sx={{
        display: "flex",
        alignItems: "flex-start",
        gap: 0.5,
        "& .point-action": { opacity: 0 },
        "&:hover .point-action, &:focus-within .point-action": { opacity: 1 },
      }}
    >
      <ButtonBase
        onClick={() => onShow(point)}
        title={point.quote}
        sx={{
          flex: 1,
          minWidth: 0,
          flexDirection: "column",
          alignItems: "stretch",
          textAlign: "left",
          borderRadius: 1,
          px: 0.5,
          py: 0.5,
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
          <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
            {point.title}
          </Typography>
          {fact ? (
            <StatusBadge
              tone={fact.finished ? "success" : "neutral"}
              label={t("agentChat.points.fact", { label: fact.label, status: fact.status })}
            />
          ) : null}
        </Box>
        {point.summary || stateKey ? (
          <Typography variant="caption" color="textSecondary" sx={{ overflowWrap: "anywhere" }}>
            {stateKey ? `${t(stateKey)} · ` : ""}
            {point.summary}
          </Typography>
        ) : null}
      </ButtonBase>
      <Box className="point-action" sx={{ flexShrink: 0, pt: 0.25 }}>
        <TooltipIconButton size="small" label={action.label} onClick={() => action.onClick(point)}>
          {action.icon}
        </TooltipIconButton>
      </Box>
    </Box>
  );
}
