import { MenuItem } from "@mui/material";
import type { LinkTarget } from "@renderer/domains/preferences";
import { displaySettingsStore } from "@renderer/domains/preferences";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsCompactSelect } from "@renderer/ui/settings/SettingsCompactSelect";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useTranslation } from "react-i18next";

const LINK_TARGET_OPTIONS: LinkTarget[] = ["built-in", "external"];

export function LinkSettingsView() {
  const { t } = useTranslation();
  const linkTarget = displaySettingsStore((state) => state.linkTarget);

  return (
    <>
      <SettingsSectionHeader title={t("settings.links.title")} description={t("settings.links.description")} />
      <SettingsCard>
        <SettingsControlRow
          title={t("settings.links.targetLabel")}
          control={
            <SettingsCompactSelect
              width={240}
              value={linkTarget}
              onChange={(event) => {
                const nextTarget = event.target.value as LinkTarget;
                if (nextTarget === linkTarget) {
                  return;
                }
                displaySettingsStore.getState().setLinkTarget(nextTarget);
              }}
              slotProps={{
                input: {
                  "aria-label": t("settings.links.targetLabel"),
                },
              }}
            >
              {LINK_TARGET_OPTIONS.map((option) => (
                <MenuItem key={option} value={option}>
                  {t(`settings.links.options.${option}`)}
                </MenuItem>
              ))}
            </SettingsCompactSelect>
          }
        />
      </SettingsCard>
    </>
  );
}
