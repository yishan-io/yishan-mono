import { Box } from "@mui/material";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";
import { ComputerUseCard } from "./ComputerUseCard";

/** The Computer use settings page: the Yishan agent's built-in open-computer-use server, its install and grants. */
export function ComputerUseSettingsView() {
  const { t } = useTranslation();
  return (
    <Box data-testid="computer-use-settings-panel">
      <SettingsSectionHeader
        title={t("settings.customize.computerUse.title")}
        description={t("settings.customize.computerUse.pageDescription")}
      />
      <ComputerUseCard />
    </Box>
  );
}
