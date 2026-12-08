import { Box, Typography } from "@mui/material";
import { AgentIcon } from "@renderer/ui/agent/AgentIcon";
import { formatTimeAgo } from "@renderer/ui/common/formatTimeAgo";
import type { SubscriptionUsageSnapshot } from "@shared/contracts/generated/daemon";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { UsageWindowRow } from "./UsageWindowRow";
import { familyAgent } from "./usagePresentation";

/** The logo hangs left of the text: its 16px plus the 8px gap. */
const ICON_HANG = 3;

/** Where the text of a section starts, so its title and windows line up. */
const USAGE_CONTENT_INSET = 2 + ICON_HANG;

type Props = {
  snapshot: SubscriptionUsageSnapshot;
  now: number;
};

/** One subscription: its name and plan, when it was read, its windows, credits and check problem. */
export function FamilyUsage({ snapshot, now }: Props) {
  const { t } = useTranslation();
  const agent = familyAgent(snapshot.family);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25, pl: USAGE_CONTENT_INSET, pr: 2, py: 1.5 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        {agent ? (
          <Box sx={{ display: "inline-flex", ml: -ICON_HANG }}>
            <AgentIcon agentKind={agent} context="tabMenu" decorative />
          </Box>
        ) : null}
        <Typography variant="subtitle2" noWrap>
          {t(`subscriptionUsage.families.${snapshot.family}`, { defaultValue: snapshot.family })}
        </Typography>
        {snapshot.plan ? (
          <Typography variant="caption" color="textSecondary" noWrap>
            {capitalize(snapshot.plan)}
          </Typography>
        ) : null}
        <Typography variant="caption" color="textSecondary" noWrap sx={{ flex: 1, textAlign: "right" }}>
          {snapshot.observedAt ? formatTimeAgo(snapshot.observedAt, t) : ""}
        </Typography>
      </Box>
      {snapshot.windows.map((window) => (
        <UsageWindowRow key={`${window.kind}:${window.model ?? ""}`} window={window} now={now} />
      ))}
      {snapshot.credits?.hasCredits ? (
        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
          <Typography variant="body2">{t("subscriptionUsage.credits")}</Typography>
          <Typography variant="body2">
            {snapshot.credits.unlimited ? t("subscriptionUsage.unlimited") : (snapshot.credits.balance ?? "")}
          </Typography>
        </Box>
      ) : null}
      {snapshot.status === "ok" ? null : (
        <Typography variant="caption" sx={{ color: "warning.main" }}>
          {statusMessage(snapshot, t)}
        </Typography>
      )}
    </Box>
  );
}

function statusMessage(snapshot: SubscriptionUsageSnapshot, t: TFunction): string {
  if (snapshot.status === "not-signed-in") return t(`subscriptionUsage.status.notSignedIn.${snapshot.family}`);
  return snapshot.message || t("subscriptionUsage.status.failed");
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
