import { Alert, Box, Button } from "@mui/material";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { LuRefreshCw } from "react-icons/lu";
import { ToolCheckList } from "../tool-setup/ToolCheckList";
import { useToolChecks } from "../tool-setup/useToolChecks";

/** The Tools settings page: the same checks as the setup page, without its Skip and Continue. */
export function ToolsSettingsView() {
  const { t } = useTranslation();
  const { checks, isChecking, hasLoadError, recheck } = useToolChecks();

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.tools.title")}
        description={t("settings.tools.description")}
        action={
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
        }
      />
      {hasLoadError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {t("onboarding.toolSetup.loadError")}
        </Alert>
      ) : null}
      <SettingsCard>
        <ToolCheckList checks={checks} isChecking={isChecking} />
      </SettingsCard>
    </Box>
  );
}
