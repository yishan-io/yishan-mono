import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { useTranslation } from "react-i18next";
import { scriptOutputStore } from "../../state/scriptOutputStore";

/** The output of the failed workspace script that a toast opened. */
export function ScriptOutputDialog() {
  const { t } = useTranslation();
  const output = scriptOutputStore((state) => state.output);
  const close = scriptOutputStore((state) => state.close);
  useDialogRegistration(Boolean(output));

  return (
    <Dialog
      open={Boolean(output)}
      onClose={close}
      fullWidth
      maxWidth="md"
      aria-labelledby="workspace-lifecycle-warning-dialog-title"
    >
      <DialogTitle id="workspace-lifecycle-warning-dialog-title">{t("workspace.notice.outputTitle")}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1.5}>
          <Typography variant="body2">
            <strong>{t("workspace.notice.workspace")}</strong> {output?.workspaceName}
          </Typography>
          <Typography variant="body2">
            <strong>{t("workspace.notice.kind")}</strong> {output?.warning.scriptKind}
          </Typography>
          <Typography variant="body2">
            <strong>{t("workspace.notice.command")}</strong> {output?.warning.command}
          </Typography>
          <Typography variant="body2">
            <strong>{t("workspace.notice.exitCode")}</strong> {output?.warning.exitCode ?? "null"}
          </Typography>
          <Typography variant="body2">
            <strong>{t("workspace.notice.signal")}</strong> {output?.warning.signal ?? "null"}
          </Typography>
          <Typography variant="body2">
            <strong>{t("workspace.notice.timedOut")}</strong>{" "}
            {output?.warning.timedOut ? t("workspace.notice.yes") : t("workspace.notice.no")}
          </Typography>
          <Typography variant="body2">
            <strong>{t("workspace.notice.logFile")}</strong>{" "}
            {output?.warning.logFilePath ?? t("workspace.notice.notAvailable")}
          </Typography>
          <Typography variant="subtitle2">stderr</Typography>
          <Typography
            component="pre"
            variant="caption"
            sx={{
              m: 0,
              p: 1.25,
              borderRadius: 1,
              bgcolor: "action.hover",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontFamily: MONO_FONT_FAMILY,
            }}
          >
            {output?.warning.stderrExcerpt || t("workspace.notice.empty")}
          </Typography>
          <Typography variant="subtitle2">stdout</Typography>
          <Typography
            component="pre"
            variant="caption"
            sx={{
              m: 0,
              p: 1.25,
              borderRadius: 1,
              bgcolor: "action.hover",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontFamily: MONO_FONT_FAMILY,
            }}
          >
            {output?.warning.stdoutExcerpt || t("workspace.notice.empty")}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t("common.actions.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
