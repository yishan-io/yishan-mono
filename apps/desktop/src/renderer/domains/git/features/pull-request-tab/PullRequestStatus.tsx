import { Box, Typography } from "@mui/material";
import { openLink } from "@renderer/domains/browser";
import type { GitPullRequestCheck, GitPullRequestDeployment } from "@shared/contracts/generated/daemon";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuCheck, LuCircleDashed, LuX } from "react-icons/lu";
import { PullRequestRow, PullRequestSection } from "./PullRequestSection";

interface Props {
  checks: GitPullRequestCheck[];
  /** A button on each failed check's row. */
  failedAction?: ReactNode;
}

const checkStateIcons = {
  success: LuCheck,
  failure: LuX,
  pending: LuCircleDashed,
};

type CheckStatePresentation = {
  icon: keyof typeof checkStateIcons;
  color: "success.main" | "error.main" | "text.secondary";
};

/** Maps a pull-request check state to its icon and semantic color token. */
export function getCheckStatePresentation(state: string): CheckStatePresentation {
  const normalizedState = state.toUpperCase();

  if (normalizedState === "SUCCESS") {
    return { icon: "success", color: "success.main" };
  }

  if (["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED"].includes(normalizedState)) {
    return { icon: "failure", color: "error.main" };
  }

  return { icon: "pending", color: "text.secondary" };
}

function CheckStateIcon({ state }: { state: string }) {
  const presentation = getCheckStatePresentation(state);
  const Icon = checkStateIcons[presentation.icon];

  return (
    <Box sx={{ color: presentation.color, display: "inline-flex" }}>
      <Icon size={14} />
    </Box>
  );
}

/** The pull request's checks; each row opens the check's run. */
export function PullRequestChecks({ checks, failedAction }: Props) {
  const { t } = useTranslation();

  if (checks.length === 0) {
    return null;
  }

  return (
    <PullRequestSection title={t("workspace.pr.checks")} count={checks.length} level="pull-request">
      {checks.map((check) => (
        <PullRequestRow
          key={`${check.workflow ?? ""}:${check.name}`}
          icon={<CheckStateIcon state={check.state} />}
          title={check.workflow ? `${check.workflow} / ${check.name}` : check.name}
          detail={check.description ? <Detail>{check.description}</Detail> : undefined}
          url={check.url}
          onOpen={(url) => void openLink({ url })}
          action={getCheckStatePresentation(check.state).icon === "failure" ? failedAction : undefined}
        />
      ))}
    </PullRequestSection>
  );
}

/** The pull request's deployments; each row opens the deployed environment. */
export function PullRequestDeployments({ deployments }: { deployments: GitPullRequestDeployment[] }) {
  const { t } = useTranslation();

  if (deployments.length === 0) {
    return null;
  }

  return (
    <PullRequestSection title={t("workspace.pr.deployments")} count={deployments.length} level="pull-request">
      {deployments.map((deployment) => (
        <PullRequestRow
          key={deployment.id}
          icon={<CheckStateIcon state={deployment.state ?? ""} />}
          title={deployment.environment || t("workspace.info.unavailable")}
          detail={<Detail>{[deployment.state, deployment.description].filter(Boolean).join(" · ")}</Detail>}
          url={deployment.environmentUrl}
          onOpen={(url) => void openLink({ url })}
        />
      ))}
    </PullRequestSection>
  );
}

function Detail({ children }: { children: string }) {
  return (
    <Typography variant="caption" component="div" noWrap color="textSecondary">
      {children}
    </Typography>
  );
}
