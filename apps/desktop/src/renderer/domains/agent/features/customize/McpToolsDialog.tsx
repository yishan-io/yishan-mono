import { Alert, Box, Dialog, DialogContent, DialogTitle, IconButton, Stack, Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import type { McpServerInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { PiXBold } from "react-icons/pi";
import { customizeQueries } from "../../queries/customizeQueries";

const DIALOG_SIZE = { xs: "100%", sm: 720 };
const DIALOG_SX = { "& .MuiDialog-paper": { maxWidth: DIALOG_SIZE } };
const TITLE_SX = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 };

type McpToolsDialogProps = {
  server: McpServerInfo;
  cwd: string | undefined;
  onClose: () => void;
};

/** Connects an MCP server once and shows whether it connected and the tools it offers. */
export function McpToolsDialog({ server, cwd, onClose }: McpToolsDialogProps) {
  const { t } = useTranslation();
  const { data: probe, error, isPending } = useQuery(customizeQueries.mcpProbe(useQueryScope(), server.name, cwd));

  return (
    <Dialog open onClose={onClose} maxWidth={false} fullWidth sx={DIALOG_SX}>
      <DialogTitle sx={TITLE_SX}>
        <Box component="span">{t("settings.customize.mcp.dialogs.tools.title", { name: server.name })}</Box>
        <IconButton onClick={onClose} aria-label={t("settings.back")}>
          <PiXBold size={16} />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        {isPending ? <CenteredSpinner /> : null}
        {error ? <Alert severity="error">{getErrorMessage(error)}</Alert> : null}
        {probe && probe.state !== "connected" ? (
          <Alert severity={probe.state === "needs-auth" ? "warning" : "error"} sx={{ mb: 2 }}>
            {t(`settings.customize.mcp.dialogs.tools.state.${probe.state === "needs-auth" ? "needsAuth" : "failed"}`)}
            {probe.error ? ` ${probe.error}` : ""}
          </Alert>
        ) : null}
        {probe?.state === "connected" && probe.tools.length === 0 ? (
          <Typography variant="body2" color="textSecondary">
            {t("settings.customize.mcp.dialogs.tools.empty")}
          </Typography>
        ) : null}
        <Stack spacing={1.5}>
          {probe?.tools.map((tool) => (
            <Box key={tool.toolName}>
              <Typography variant="mono" sx={{ fontWeight: 600 }}>
                {tool.toolName}
              </Typography>
              {tool.description ? (
                <Typography variant="body2" color="textSecondary" sx={{ whiteSpace: "pre-wrap" }}>
                  {tool.description}
                </Typography>
              ) : null}
            </Box>
          ))}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
