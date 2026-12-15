import { Button, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { ToolCheck } from "./toolChecks";
import { useCliToolInstall } from "./useCliToolInstall";

/** Installs the yishan command, or uninstalls it when Yishan installed it; an install made elsewhere stays. */
export function YishanCliAction({ check }: { check: ToolCheck }) {
  const { t } = useTranslation();
  const { install, uninstall, isInstalling, isUninstalling, error } = useCliToolInstall("yishan");
  if (check.state === "unknown") return null;
  const isInstalled = check.state === "ready";
  const key = "onboarding.toolSetup.tools.yishan";

  return (
    <Stack sx={{ alignItems: "flex-end" }}>
      {isInstalled ? (
        <Button
          size="small"
          color="inherit"
          loading={isUninstalling}
          disabled={!check.managedInstall}
          onClick={uninstall}
        >
          {t(isUninstalling ? `${key}.uninstalling` : `${key}.uninstall`)}
        </Button>
      ) : (
        <Button size="small" variant="contained" color="primary" loading={isInstalling} onClick={install}>
          {t(isInstalling ? `${key}.installing` : `${key}.installAction`)}
        </Button>
      )}
      {error ? (
        <Typography variant="caption" color="error">
          {error}
        </Typography>
      ) : null}
    </Stack>
  );
}
