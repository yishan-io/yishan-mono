import { Box, Popover, Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { HoverOutlineButton } from "@renderer/ui/common/HoverOutlineButton";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { subscriptionUsageQueries } from "../../queries/subscriptionUsageQueries";
import { FamilyIcon } from "./FamilyIcon";
import { UsageDetails } from "./UsageDetails";
import {
  formatPercent,
  headlinePercent,
  showsOnButton,
  usageLevel,
  usageLevelColor,
  visibleSnapshots,
} from "./usagePresentation";
import { useMinuteClock } from "./useMinuteClock";

const ANCHOR_ORIGIN = { vertical: "bottom", horizontal: "right" } as const;
const TRANSFORM_ORIGIN = { vertical: "top", horizontal: "right" } as const;
const POPOVER_SLOT_PROPS = { paper: { sx: { mt: 0.5 } } } as const;

/**
 * Title bar button with the fullest window of each subscription (Claude, Codex), and the DeepSeek mark in the
 * error color once its balance is used up; it opens their details. Hidden while there is no usage to show.
 */
export function UsageMonitor() {
  const { t } = useTranslation();
  const { data } = useQuery(subscriptionUsageQueries.list(useQueryScope()));
  const snapshots = useMemo(() => visibleSnapshots(data), [data]);
  const now = useMinuteClock();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchorEl(null), []);

  if (snapshots.length === 0) {
    return null;
  }

  return (
    <>
      <HoverOutlineButton
        aria-label={t("subscriptionUsage.toggleLabel")}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{ minWidth: 0, px: 1, minHeight: 28, gap: 1 }}
      >
        {snapshots.map((snapshot) => {
          if (!showsOnButton(snapshot, snapshots)) return null;
          if (snapshot.balance) {
            const color = snapshot.balance.available ? undefined : "error.main";
            return <FamilyIcon key={snapshot.family} family={snapshot.family} color={color} />;
          }
          const percent = headlinePercent(snapshot, now);
          return (
            <Box key={snapshot.family} sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
              <FamilyIcon family={snapshot.family} />
              <Typography
                variant="caption"
                noWrap
                sx={{ fontSize: 12, lineHeight: 1.2, color: usageLevelColor(usageLevel(percent)) }}
              >
                {formatPercent(percent)}
              </Typography>
            </Box>
          );
        })}
      </HoverOutlineButton>
      <Popover
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        anchorOrigin={ANCHOR_ORIGIN}
        transformOrigin={TRANSFORM_ORIGIN}
        slotProps={POPOVER_SLOT_PROPS}
        onClose={close}
      >
        <UsageDetails snapshots={snapshots} now={now} />
      </Popover>
    </>
  );
}
