import { Alert, Box, LinearProgress, Snackbar } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router-dom";
import { ShortcutsProvider } from "./shortcuts/ShortcutsProvider";
import { useDaemonConnectionPhase } from "./useDaemonConnectionPhase";

/**
 * Renders the app frame and route content, with a notice while a lost
 * connection to the daemon is made again. Before the first connection the
 * workspace page shows the start itself.
 */
export function AppFrame() {
  const { t } = useTranslation();
  const isReconnecting = useDaemonConnectionPhase() === "reconnecting";

  return (
    <Box
      sx={{
        height: "100vh",
        width: "100%",
        display: "relative",
        overflow: "hidden",
        bgcolor: "background.default",
        color: "text.primary",
        boxSizing: "border-box",
        flex: 1,
      }}
    >
      {isReconnecting ? (
        <LinearProgress
          color="warning"
          sx={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: (theme) => theme.zIndex.snackbar }}
        />
      ) : null}
      <ShortcutsProvider>
        <Outlet />
      </ShortcutsProvider>
      <Snackbar open={isReconnecting} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity="warning" variant="filled">
          {t("daemon.connection.reconnecting")}
        </Alert>
      </Snackbar>
    </Box>
  );
}
