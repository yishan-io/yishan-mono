import { Button } from "@mui/material";
import { ContentDialog } from "@renderer/ui/common/ContentDialog";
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
    <ContentDialog
      open
      size="sm"
      title={t("settings.customize.mcp.dialogs.signIn.title", { name: server })}
      actions={
        state.status === "failed" ? (
          <Button color="primary" variant="contained" onClick={() => void start(server)}>
            {t("settings.customize.mcp.actions.retry")}
          </Button>
        ) : undefined
      }
      onClose={onClose}
    >
      <ProviderSignInPanel state={state} onRespond={(promptId, value) => void respond(promptId, value)} />
    </ContentDialog>
  );
}
