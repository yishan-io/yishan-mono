import { Box, Button, Stack, Typography } from "@mui/material";
import { type AppHotkeyId, useCustomHotkeys, useHotkeyRecorder } from "@tanstack/react-hotkeys";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { TAB_INDEX_HOTKEYS } from "../../../../shortcuts/appHotkeys";

export const KEYBINDING_GRID_COLUMNS = { xs: "1fr", md: "1.4fr 1fr 1fr" };

type KeybindingRowLayoutProps = {
  descriptionKey: string;
  areaLabel: string;
  keys: ReactNode;
  controls?: ReactNode;
  message?: string;
};

/** One row of the shortcut table: the action and where it works, its keys, and the controls. */
export function KeybindingRowLayout({ descriptionKey, areaLabel, keys, controls, message }: KeybindingRowLayoutProps) {
  const { t } = useTranslation();
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: KEYBINDING_GRID_COLUMNS,
        gap: 1,
        alignItems: "center",
        px: 1.5,
        py: 1.2,
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      <Box>
        <Typography variant="body2" sx={{ color: "text.primary" }}>
          {t(descriptionKey)}
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {areaLabel}
        </Typography>
      </Box>
      <Box>
        {keys}
        {message ? (
          <Typography variant="caption" sx={{ color: "warning.main", display: "block" }}>
            {message}
          </Typography>
        ) : null}
      </Box>
      {controls ?? <Box />}
    </Box>
  );
}

type KeybindingRowProps = {
  id: AppHotkeyId;
  descriptionKey: string;
  areaLabel: string;
  keys: ReactNode;
  isCustom: boolean;
  /** Translates the ids of the shortcuts a recorded hotkey would collide with into their names. */
  describeShortcuts: (ids: string[]) => string;
};

/**
 * A shortcut the user can rebind: Remap records the next key press. A hotkey that another shortcut
 * uses is refused, and recording goes on until a free one is pressed or Escape cancels.
 */
export function KeybindingRow({
  id,
  descriptionKey,
  areaLabel,
  keys,
  isCustom,
  describeShortcuts,
}: KeybindingRowProps) {
  const { t } = useTranslation();
  const { findConflicts, setCustomHotkey, resetCustomHotkey } = useCustomHotkeys();
  const [conflictMessage, setConflictMessage] = useState<string>();
  const recorder = useHotkeyRecorder({
    validate: (hotkey, context) => {
      const isTabIndexHotkey = TAB_INDEX_HOTKEYS.some((tabHotkey) => tabHotkey === hotkey);
      const conflictIds = findConflicts(id, hotkey, context).map((conflict) => conflict.id);
      if (conflictIds.length === 0 && !isTabIndexHotkey) {
        return true;
      }

      const actions = isTabIndexHotkey ? t("keybindings.actions.selectTabByIndex") : describeShortcuts(conflictIds);
      return t("keybindings.captureConflict", { actions });
    },
    onReject: (rejection) => setConflictMessage(rejection.message),
    onRecord: (hotkey, context) => {
      setConflictMessage(undefined);
      setCustomHotkey(id, hotkey, context);
    },
    onCancel: () => setConflictMessage(undefined),
  });

  const controls = recorder.isRecording ? (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
      <Typography variant="caption" sx={{ color: "text.secondary", minWidth: 120 }}>
        {t("keybindings.inputHint")}
      </Typography>
      <Button size="small" onClick={recorder.cancelRecording}>
        {t("common.actions.cancel")}
      </Button>
    </Stack>
  ) : (
    <Stack direction="row" spacing={1}>
      <Button size="small" onClick={recorder.startRecording}>
        {t("keybindings.remap")}
      </Button>
      <Button size="small" disabled={!isCustom} onClick={() => resetCustomHotkey(id)}>
        {t("keybindings.reset")}
      </Button>
    </Stack>
  );

  return (
    <KeybindingRowLayout
      descriptionKey={descriptionKey}
      areaLabel={areaLabel}
      keys={keys}
      controls={controls}
      message={recorder.isRecording ? conflictMessage : undefined}
    />
  );
}
