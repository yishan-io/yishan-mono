import { Box, Stack, Typography } from "@mui/material";
import { AgentIcon } from "@renderer/ui/agent/AgentIcon";
import { StatusBadge, type StatusTone } from "@renderer/ui/common/StatusBadge";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuSquareTerminal } from "react-icons/lu";
import { SiGit, SiGithub } from "react-icons/si";
import { CommandLine } from "./CommandLine";
import type { SetupToolId, ToolCheck, ToolCheckState } from "./toolChecks";

type Props = {
  check: ToolCheck;
  isChecking: boolean;
  /** A button the row offers next to its state, such as installing the tool. */
  action?: ReactNode;
};

const ICON_BY_TOOL: Record<SetupToolId, ReactNode> = {
  git: <SiGit size={16} />,
  github: <SiGithub size={16} />,
  claude: <AgentIcon agentKind="claude" context="settingsRow" decorative />,
  yishan: <LuSquareTerminal size={16} />,
};

const TONE_BY_STATE: Record<ToolCheckState, StatusTone> = {
  ready: "success",
  missing: "warning",
  loggedOut: "warning",
  unknown: "neutral",
};

/** One tool on the setup page: what it is for, whether it is ready, and the commands that set it up. */
export function ToolCheckRow({ check, isChecking, action }: Props) {
  const { t } = useTranslation();
  const { toolId, required, state, version, account, steps } = check;
  const meta = [
    t(required ? "onboarding.toolSetup.required" : "onboarding.toolSetup.optional"),
    version ? `v${version}` : null,
    account ? t("onboarding.toolSetup.account", { account }) : null,
  ].filter(Boolean);
  const badgeLabel =
    isChecking && state === "unknown"
      ? t("onboarding.toolSetup.state.checking")
      : t(`onboarding.toolSetup.state.${state}`);

  return (
    <Stack spacing={1} sx={{ py: 1.5 }} data-testid={`tool-check-${toolId}`}>
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5 }}>
        <Box sx={{ display: "grid", placeItems: "center", height: 20, flexShrink: 0 }}>{ICON_BY_TOOL[toolId]}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {t(`onboarding.toolSetup.tools.${toolId}.name`)}
          </Typography>
          <Typography variant="caption" color="textSecondary" component="p">
            {t(`onboarding.toolSetup.tools.${toolId}.description`)}
          </Typography>
          <Typography variant="caption" color="textSecondary" component="p">
            {meta.join(" · ")}
          </Typography>
        </Box>
        <StatusBadge label={badgeLabel} tone={TONE_BY_STATE[state]} />
        {action}
      </Box>
      {steps.length > 0 ? (
        <Stack spacing={0.75} sx={{ pl: 4 }}>
          {steps.map((step) => (
            <Box key={step.command}>
              <Typography variant="caption" color="textSecondary" component="p" sx={{ mb: 0.5 }}>
                {t(`onboarding.toolSetup.tools.${toolId}.${step.kind}`)}
              </Typography>
              <CommandLine command={step.command} />
            </Box>
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
}
