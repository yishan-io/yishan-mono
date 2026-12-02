import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Snackbar,
  Stack,
  Typography,
} from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { MONO_FONT_FAMILY } from "@renderer/ui/codeThemes";
import { useTranslation } from "react-i18next";
import { workspaceLifecycleNoticeStore } from "../../../../domains/workspace/state/workspaceLifecycleNoticeStore";

/** Renders in-app snackbar and detail dialog for lifecycle script warnings. */
export function WorkspaceLifecycleNoticeView() {
  const { t } = useTranslation();
  const activeNotice = workspaceLifecycleNoticeStore((state) => state.noticeQueue[0] ?? null);
  const detailNotice = workspaceLifecycleNoticeStore((state) => state.detailNotice);
  const dismissActiveNotice = workspaceLifecycleNoticeStore((state) => state.dismissActiveNotice);
  const openActiveNoticeDetails = workspaceLifecycleNoticeStore((state) => state.openActiveNoticeDetails);
  const closeDetailNotice = workspaceLifecycleNoticeStore((state) => state.closeDetailNotice);
  useDialogRegistration(Boolean(detailNotice));

  const scriptFailedKey =
    activeNotice?.kind === "lifecycle" && activeNotice.warning.scriptKind === "setup"
      ? "workspace.notice.setupFailed"
      : "workspace.notice.postFailed";
  const activeTitle = activeNotice?.kind === "error" ? activeNotice.title : t(scriptFailedKey);
  const activeMessage =
    activeNotice?.kind === "error"
      ? activeNotice.message
      : activeNotice
        ? `${activeNotice.workspaceName}: ${activeNotice.warning.message}`
        : "";

  return (
    <>
      <Snackbar
        open={Boolean(activeNotice)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        autoHideDuration={12_000}
        onClose={() => {
          dismissActiveNotice();
        }}
      >
        <Alert
          severity={activeNotice?.kind === "error" ? "error" : "warning"}
          sx={{ alignItems: "center", minWidth: 380 }}
          action={
            <Stack direction="row" spacing={0.5}>
              {activeNotice?.kind === "lifecycle" ? (
                <Button color="inherit" size="small" onClick={openActiveNoticeDetails}>
                  {t("workspace.notice.viewOutput")}
                </Button>
              ) : null}
              <Button color="inherit" size="small" onClick={dismissActiveNotice}>
                {t("workspace.notice.dismiss")}
              </Button>
            </Stack>
          }
        >
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {activeTitle}
          </Typography>
          <Typography variant="caption" sx={{ display: "block" }}>
            {activeMessage}
          </Typography>
        </Alert>
      </Snackbar>

      <Dialog
        open={Boolean(detailNotice)}
        onClose={closeDetailNotice}
        fullWidth
        maxWidth="md"
        aria-labelledby="workspace-lifecycle-warning-dialog-title"
      >
        <DialogTitle id="workspace-lifecycle-warning-dialog-title">{t("workspace.notice.outputTitle")}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5}>
            <Typography variant="body2">
              <strong>{t("workspace.notice.workspace")}</strong> {detailNotice?.workspaceName}
            </Typography>
            <Typography variant="body2">
              <strong>{t("workspace.notice.kind")}</strong> {detailNotice?.warning.scriptKind}
            </Typography>
            <Typography variant="body2">
              <strong>{t("workspace.notice.command")}</strong> {detailNotice?.warning.command}
            </Typography>
            <Typography variant="body2">
              <strong>{t("workspace.notice.exitCode")}</strong> {detailNotice?.warning.exitCode ?? "null"}
            </Typography>
            <Typography variant="body2">
              <strong>{t("workspace.notice.signal")}</strong> {detailNotice?.warning.signal ?? "null"}
            </Typography>
            <Typography variant="body2">
              <strong>{t("workspace.notice.timedOut")}</strong>{" "}
              {detailNotice?.warning.timedOut ? t("workspace.notice.yes") : t("workspace.notice.no")}
            </Typography>
            <Typography variant="body2">
              <strong>{t("workspace.notice.logFile")}</strong>{" "}
              {detailNotice?.warning.logFilePath ?? t("workspace.notice.notAvailable")}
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
              {detailNotice?.warning.stderrExcerpt || t("workspace.notice.empty")}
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
              {detailNotice?.warning.stdoutExcerpt || t("workspace.notice.empty")}
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDetailNotice}>{t("common.actions.close")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
