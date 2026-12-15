import { Alert, Box, Button, Stack } from "@mui/material";
import { updatePreference } from "@renderer/domains/preferences";
import { useTranslation } from "react-i18next";
import { LuRefreshCw } from "react-icons/lu";
import { toolSetupPreference } from "../../queries/toolSetupPreference";
import { ToolCheckList } from "./ToolCheckList";
import { useToolChecks } from "./useToolChecks";

type Props = {
  /** Called after the user continues or skips; the choice is already saved. */
  onDone: () => void;
};

/**
 * The tool setup step: each tool Yishan needs, whether it is installed and logged in, and how to set it up. Skip
 * and Continue both mark the setup as seen, so it does not come back on its own.
 */
export function ToolSetupPanel({ onDone }: Props) {
  const { t } = useTranslation();
  const { checks, isRequiredReady, isChecking, hasLoadError, recheck } = useToolChecks();
  const finish = () => {
    void updatePreference(toolSetupPreference, { dismissed: true });
    onDone();
  };

  return (
    <Stack spacing={2}>
      {hasLoadError ? <Alert severity="error">{t("onboarding.toolSetup.loadError")}</Alert> : null}
      <ToolCheckList checks={checks} isChecking={isChecking} />
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Button
          size="small"
          variant="text"
          onClick={recheck}
          loading={isChecking}
          loadingPosition="start"
          startIcon={<LuRefreshCw size={14} />}
        >
          {t("onboarding.toolSetup.checkAgain")}
        </Button>
        <Box sx={{ flex: 1 }} />
        {isRequiredReady ? null : (
          <Button size="small" variant="text" onClick={finish}>
            {t("onboarding.toolSetup.skip")}
          </Button>
        )}
        <Button size="small" variant="contained" color="primary" disabled={!isRequiredReady} onClick={finish}>
          {t("onboarding.toolSetup.continue")}
        </Button>
      </Box>
    </Stack>
  );
}
