import { Box, Divider, IconButton, Tooltip } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { showToast } from "@renderer/toast/toastStore";
import type { SubscriptionUsageSnapshot } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { LuRefreshCw } from "react-icons/lu";
import { refreshSubscriptionUsage } from "../../mutations/refreshSubscriptionUsage";
import { FamilyUsage } from "./FamilyUsage";

type Props = {
  snapshots: SubscriptionUsageSnapshot[];
  now: number;
};

/** The popover's content: every subscription's windows, and a refresh that checks them all now. */
export function UsageDetails({ snapshots, now }: Props) {
  const { t } = useTranslation();
  const scope = useQueryScope();
  const refresh = useMutation({
    mutationFn: () => refreshSubscriptionUsage(scope),
    onError: (error) =>
      showToast({
        severity: "error",
        title: t("subscriptionUsage.refreshFailed"),
        message: getErrorMessage(error),
      }),
  });

  return (
    <Box sx={{ width: 340 }}>
      {snapshots.map((snapshot, index) => (
        <Fragment key={snapshot.family}>
          {index > 0 ? <Divider /> : null}
          <FamilyUsage snapshot={snapshot} now={now} />
        </Fragment>
      ))}
      <Divider />
      <Box sx={{ display: "flex", justifyContent: "flex-end", px: 1.5, py: 0.5 }}>
        <Tooltip title={t("subscriptionUsage.refresh")}>
          <IconButton
            size="xs"
            aria-label={t("subscriptionUsage.refresh")}
            loading={refresh.isPending}
            onClick={() => refresh.mutate()}
          >
            <LuRefreshCw size={14} />
          </IconButton>
        </Tooltip>
      </Box>
    </Box>
  );
}
