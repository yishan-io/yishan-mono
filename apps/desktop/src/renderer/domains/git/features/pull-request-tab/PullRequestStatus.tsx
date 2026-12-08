import { Box, Tooltip, Typography } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import { openLink } from "@renderer/domains/browser";
import type { GitPullRequestCheck, GitPullRequestDeployment } from "@shared/contracts/generated/daemon";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuCheck, LuCircleDashed, LuCircleSlash, LuLoaderCircle, LuX } from "react-icons/lu";
import { type CheckStateKind, checkStateKind } from "../../queries/pullRequestCheckState";
import { PullRequestRow, PullRequestSection } from "./PullRequestSection";

interface Props {
  checks: GitPullRequestCheck[];
  /** A button on each failed check's row. */
  failedAction?: ReactNode;
}

const checkStateIcons = {
  success: LuCheck,
  failure: LuX,
  skipped: LuCircleSlash,
  running: LuLoaderCircle,
  waiting: LuCircleDashed,
};

type CheckStatePresentation = {
  icon: CheckStateKind;
  color: "success.main" | "error.main" | "text.disabled" | "warning.main" | "text.secondary";
};

const checkStateColors: Record<CheckStateKind, CheckStatePresentation["color"]> = {
  success: "success.main",
  failure: "error.main",
  skipped: "text.disabled",
  running: "warning.main",
  waiting: "text.secondary",
};

const spin = keyframes({ to: { transform: "rotate(360deg)" } });

/** Maps a pull-request check state to its icon and semantic color token. */
export function getCheckStatePresentation(state: string): CheckStatePresentation {
  const kind = checkStateKind(state);
  return { icon: kind, color: checkStateColors[kind] };
}

/** A state in words for a state without a translation: "TIMED_OUT" → "Timed out". */
function humanizeState(state: string): string {
  const words = state.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function CheckStateIcon({ state }: { state: string }) {
  const { t } = useTranslation();
  const presentation = getCheckStatePresentation(state);
  const Icon = checkStateIcons[presentation.icon];
  const label = state
    ? t(`workspace.pr.checkState.${state.toLowerCase()}`, { defaultValue: humanizeState(state) })
    : t("workspace.pr.checkState.unknown");

  return (
    <Tooltip title={label} placement="top" disableInteractive>
      <Box
        component="span"
        role="img"
        aria-label={label}
        sx={{
          color: presentation.color,
          display: "inline-flex",
          ...(presentation.icon === "running" && { "& svg": { animation: `${spin} 1s linear infinite` } }),
        }}
      >
        <Icon size={14} />
      </Box>
    </Tooltip>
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
          dense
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
          dense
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
