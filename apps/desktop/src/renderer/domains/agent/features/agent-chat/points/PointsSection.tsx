import { Box, ButtonBase, CircularProgress, Typography } from "@mui/material";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { ConversationPoint } from "@yishan-io/core/daemon/generated";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown, LuChevronRight, LuEyeOff, LuUndo2 } from "react-icons/lu";
import { dismissPoint, restorePoint } from "../../../mutations/pointMutations";
import { PointRow } from "./PointRow";
import { jumpToMessage } from "./jumpToPoint";
import { WAITING_SHOWN, groupPoints } from "./points";

type Props = {
  sessionId: string;
  points: readonly ConversationPoint[];
  /** The list is being brought up to date. */
  isUpdating: boolean;
};

/** The chat's points: what waits for the user, what is still open, and folded away what is settled or dismissed. */
export function PointsSection({ sessionId, points, isUpdating }: Props) {
  const { t } = useTranslation();
  const groups = groupPoints(points);
  const [showAllWaiting, setShowAllWaiting] = useState(false);
  const waiting = showAllWaiting ? groups.waiting : groups.waiting.slice(0, WAITING_SHOWN);
  const hiddenWaiting = groups.waiting.length - waiting.length;

  const show = (point: ConversationPoint) => {
    void jumpToMessage(sessionId, point.messageId)
      .then((found) => {
        if (!found) showToast({ severity: "warning", message: t("agentChat.points.notFound") });
      })
      .catch((error) => showToast({ severity: "error", message: getErrorMessage(error) }));
  };
  const dismiss = {
    label: t("agentChat.points.dismiss"),
    icon: <LuEyeOff size={14} />,
    onClick: (point: ConversationPoint) =>
      run(async () => {
        await dismissPoint(point);
        showToast({
          severity: "success",
          message: t("agentChat.points.dismissed", { title: point.title }),
          action: { label: t("agentChat.points.undo"), onClick: () => run(() => restorePoint(point)) },
        });
      }),
  };
  const restore = {
    label: t("agentChat.points.restore"),
    icon: <LuUndo2 size={14} />,
    onClick: (point: ConversationPoint) => run(() => restorePoint(point)),
  };
  const rows = (list: readonly ConversationPoint[], action: typeof dismiss) =>
    list.map((point) => <PointRow key={point.id} point={point} onShow={show} action={action} />);

  return (
    <Box
      component="section"
      data-testid="conversation-points"
      sx={{ flexShrink: 0, maxHeight: "50%", overflowY: "auto" }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, pl: 1.5, pr: 1, py: 0.5 }}>
        <Typography variant="overline" color="textSecondary" sx={{ flex: 1 }}>
          {t("agentChat.points.title")}
        </Typography>
        {isUpdating ? <CircularProgress size={12} aria-label={t("agentChat.points.updating")} /> : null}
      </Box>
      <Box sx={{ px: 1, pb: 1, borderBottom: 1, borderColor: "divider" }}>
        {groups.waiting.length > 0 ? (
          <Group label={t("agentChat.points.waiting")}>
            {rows(waiting, dismiss)}
            {hiddenWaiting > 0 ? (
              <ToggleLine
                label={t("agentChat.points.more", { count: hiddenWaiting })}
                onClick={() => setShowAllWaiting(true)}
              />
            ) : null}
          </Group>
        ) : null}
        {groups.open.length > 0 ? <Group label={t("agentChat.points.open")}>{rows(groups.open, dismiss)}</Group> : null}
        <FoldedGroup label={t("agentChat.points.settled", { count: groups.settled.length })}>
          {rows(groups.settled, dismiss)}
        </FoldedGroup>
        <FoldedGroup label={t("agentChat.points.dismissedGroup", { count: groups.dismissed.length })}>
          {rows(groups.dismissed, restore)}
        </FoldedGroup>
      </Box>
    </Box>
  );
}

function run(action: () => Promise<void>): void {
  // fire-and-forget: the list follows with the daemon's change event.
  void action().catch((error) => showToast({ severity: "error", message: getErrorMessage(error) }));
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box sx={{ pt: 0.5 }}>
      <Typography variant="caption" color="textSecondary" component="h3" sx={{ px: 0.5, fontWeight: 600 }}>
        {label}
      </Typography>
      {children}
    </Box>
  );
}

/** A group shown only when opened; nothing at all while it is empty. */
function FoldedGroup({ label, children }: { label: string; children: ReactNode[] }) {
  const [isOpen, setIsOpen] = useState(false);
  if (children.length === 0) return null;
  return (
    <Box sx={{ pt: 0.5 }}>
      <ToggleLine label={label} isOpen={isOpen} onClick={() => setIsOpen(!isOpen)} />
      {isOpen ? children : null}
    </Box>
  );
}

function ToggleLine({ label, isOpen, onClick }: { label: string; isOpen?: boolean; onClick: () => void }) {
  return (
    <ButtonBase
      aria-expanded={isOpen}
      onClick={onClick}
      sx={{ gap: 0.5, px: 0.5, py: 0.25, borderRadius: 1, color: "text.secondary", typography: "caption" }}
    >
      {isOpen === undefined ? null : isOpen ? <LuChevronDown size={12} /> : <LuChevronRight size={12} />}
      {label}
    </ButtonBase>
  );
}
