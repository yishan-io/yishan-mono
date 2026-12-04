import { Alert, AlertTitle, Button, Snackbar } from "@mui/material";
import { toastStore } from "@renderer/toast/toastStore";
import { useTranslation } from "react-i18next";

const SUCCESS_DURATION_MS = 4_000;
const PROBLEM_DURATION_MS = 12_000;

/** Shows the app-wide toasts one at a time. */
export function Toaster() {
  const { t } = useTranslation();
  const toast = toastStore((state) => state.queue[0]);
  const dismiss = toastStore((state) => state.dismiss);
  if (!toast) return null;

  const { id, severity, title, message, action } = toast;

  return (
    <Snackbar
      key={id}
      open
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      autoHideDuration={severity === "success" ? SUCCESS_DURATION_MS : PROBLEM_DURATION_MS}
      onClose={(_event, reason) => {
        if (reason !== "clickaway") dismiss(id);
      }}
    >
      <Alert
        severity={severity}
        className="electron-webkit-app-region-no-drag"
        sx={{ alignItems: "center", maxWidth: 480, overflowWrap: "anywhere" }}
        action={
          <>
            {action ? (
              <Button
                color="inherit"
                size="small"
                onClick={() => {
                  dismiss(id);
                  action.onClick();
                }}
              >
                {action.label}
              </Button>
            ) : null}
            <Button color="inherit" size="small" onClick={() => dismiss(id)}>
              {t("common.actions.close")}
            </Button>
          </>
        }
      >
        {title ? <AlertTitle>{title}</AlertTitle> : null}
        {message}
      </Alert>
    </Snackbar>
  );
}
