import { Box, Button, Stack, Typography } from "@mui/material";
import { HotkeyDisplay } from "@renderer/ui/settings/HotkeyDisplay";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useAppHotkeyList, useCustomHotkeys } from "@tanstack/react-hotkeys";
import { useTranslation } from "react-i18next";
import { appHotkeys } from "../../../../shortcuts/appHotkeys";
import { formatHotkeyKeys, getHotkeyPlatform } from "../../../../shortcuts/hotkeys";
import { KEYBINDING_GRID_COLUMNS, KeybindingRow, KeybindingRowLayout } from "./KeybindingRow";

/** Lists every shortcut with its current hotkey, and lets the user rebind or reset each one. */
export function KeybindingsSettingsView() {
  const { t } = useTranslation();
  const platform = getHotkeyPlatform();
  const items = useAppHotkeyList();
  const { customHotkeys, resetCustomHotkeys } = useCustomHotkeys();
  const areaLabel = (area: string | undefined) =>
    area === "global" ? t("keybindings.scope.global") : t("keybindings.scope.workspace");
  const describeShortcuts = (ids: string[]) =>
    ids
      .map((id) => {
        const name = (appHotkeys as Record<string, { meta?: { name?: string } }>)[id]?.meta?.name;
        return name ? t(name) : id;
      })
      .join(", ");
  const [modifier] = formatHotkeyKeys("Mod+1", platform);

  return (
    <Stack spacing={2.5}>
      <SettingsSectionHeader title={t("keybindings.title")} description={t("keybindings.subtitle")} />
      <Stack direction="row" sx={{ justifyContent: "flex-end" }}>
        <Button
          size="small"
          variant="outlined"
          disabled={Object.keys(customHotkeys).length === 0}
          onClick={resetCustomHotkeys}
        >
          {t("keybindings.resetAll")}
        </Button>
      </Stack>
      <Box
        sx={{ border: 1, borderColor: "divider", borderRadius: 1.5, overflow: "hidden", bgcolor: "background.default" }}
      >
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: KEYBINDING_GRID_COLUMNS,
            gap: 1,
            px: 1.5,
            py: 1,
            borderBottom: 1,
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          {[t("keybindings.columns.action"), t("keybindings.columns.current"), t("keybindings.columns.override")].map(
            (label) => (
              <Typography key={label} variant="caption" sx={{ color: "text.secondary" }}>
                {label}
              </Typography>
            ),
          )}
        </Box>
        {items.map(({ appHotkey, isCustom }) => (
          <KeybindingRow
            key={appHotkey.id}
            id={appHotkey.id}
            descriptionKey={appHotkey.meta?.name ?? appHotkey.id}
            areaLabel={areaLabel(appHotkey.meta?.group)}
            keys={
              typeof appHotkey.hotkey === "string" ? (
                <HotkeyDisplay keys={formatHotkeyKeys(appHotkey.hotkey, platform)} />
              ) : null
            }
            isCustom={isCustom}
            describeShortcuts={describeShortcuts}
          />
        ))}
        <KeybindingRowLayout
          descriptionKey="keybindings.actions.selectTabByIndex"
          areaLabel={areaLabel("workspace")}
          keys={<HotkeyDisplay keys={modifier ? [modifier, "1-9"] : ["1-9"]} />}
        />
      </Box>
    </Stack>
  );
}
