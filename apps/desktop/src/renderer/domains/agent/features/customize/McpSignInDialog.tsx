import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { startMcpSignIn } from "../../runtime/providerSignIn";
import { ProviderSignInPanel } from "../providers/ProviderSignInPanel";
import { type BeginSignIn, useSignIn } from "../providers/useProviderSignIn";

type McpSignInDialogProps = {
  server: string;
  cwd: string | undefined;
  onClose: () => void;
  onSignedIn: () => void;
};

/** Signs in to an MCP server through the browser; closing the dialog cancels a sign-in still running. */
export function McpSignInDialog({ server, cwd, onClose, onSignedIn }: McpSignInDialogProps) {
  const { t } = useTranslation();
  const begin = useCallback<BeginSignIn>((target, onEvent) => startMcpSignIn(target, cwd, onEvent), [cwd]);
  const onDone = useCallback(() => {
    onSignedIn();
    onClose();
  }, [onClose, onSignedIn]);
  const { state, start, respond } = useSignIn(begin, onDone);

  useEffect(() => {
    // fire-and-forget: the sign-in reports through its state.
    void start(server);
  }, [server, start]);

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("settings.customize.mcp.dialogs.signIn.title", { name: server })}</DialogTitle>
      <DialogContent dividers>
        <ProviderSignInPanel state={state} onRespond={(promptId, value) => void respond(promptId, value)} />
      </DialogContent>
      <DialogActions>
        {state.status === "failed" ? (
          <Button onClick={() => void start(server)}>{t("settings.customize.mcp.actions.retry")}</Button>
        ) : null}
        <Button onClick={onClose}>{t("settings.customize.mcp.actions.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
