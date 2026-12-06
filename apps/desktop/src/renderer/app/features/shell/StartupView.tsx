import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import yishanLogo from "../../../../assets/images/yishan-transparent.png";
import { useDaemonConnectionPhase } from "./useDaemonConnectionPhase";

/** How long a start may take before the view says why it waits. */
const SLOW_START_MS = 5_000;

/** The logo's beat; index.html's splash breathes the same, so React replacing it does not show. */
const BREATHE_MS = 2_000;
const breathe = keyframes`
  0%, 100% { opacity: 0.2; transform: translateY(0); }
  50% { opacity: 0.4; transform: translateY(-4px); }
`;

type Props = {
  /** Why loading the workspaces failed, once connected. */
  error: string | null;
  onRetry: () => void;
};

/**
 * The workspace page while the app starts: it waits for the background service and loads the
 * workspaces, says why when that takes long, and offers a retry when loading fails.
 */
export function StartupView({ error, onRetry }: Props) {
  const { t } = useTranslation();
  const phase = useDaemonConnectionPhase();
  const slow = useElapsed(SLOW_START_MS);
  const failed = error !== null && phase === "connected";

  let message = t("daemon.startup.starting");
  if (phase === "unreachable") message = t("daemon.startup.unreachable");
  else if (phase === "connected") message = t("daemon.startup.loading");
  const hint = slow && phase !== "connected" ? t(`daemon.startup.${import.meta.env.DEV ? "slowDev" : "slow"}`) : null;

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }} data-testid="startup-view">
      <Box className="electron-webkit-app-region-drag" sx={{ height: 42, minHeight: 42 }} />
      <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", px: 3, pb: 6 }}>
        {failed ? (
          <Stack spacing={2} sx={{ alignItems: "center", maxWidth: 480 }}>
            <Alert severity="error" sx={{ width: "100%" }}>
              {t("daemon.startup.loadFailed")} {error}
            </Alert>
            <Button variant="outlined" onClick={onRetry}>
              {t("daemon.startup.retry")}
            </Button>
          </Stack>
        ) : (
          <Stack spacing={2} sx={{ alignItems: "center", maxWidth: 420, textAlign: "center" }}>
            <BreathingLogo />
            <Typography variant="body2">{message}</Typography>
            {hint ? (
              <Typography variant="caption" color="textSecondary">
                {hint}
              </Typography>
            ) : null}
          </Stack>
        )}
      </Box>
    </Box>
  );
}

/** The grey logo, breathing in step with the splash it replaces. */
function BreathingLogo() {
  // The splash's animation started with the page; starting this one as far into its beat keeps them in step.
  const [delay] = useState(() => -(performance.now() % BREATHE_MS));
  return (
    <Box
      component="img"
      src={yishanLogo}
      alt=""
      aria-hidden
      sx={{
        width: 96,
        height: 74,
        filter: "grayscale(1)",
        animation: `${breathe} ${BREATHE_MS}ms ease-in-out ${delay}ms infinite`,
        "@media (prefers-reduced-motion: reduce)": { animation: "none", opacity: 0.3 },
      }}
    />
  );
}

/** Whether ms have passed since the view mounted. */
function useElapsed(ms: number): boolean {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setElapsed(true), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return elapsed;
}
