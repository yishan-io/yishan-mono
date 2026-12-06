import { Alert, Box, Stack, Typography } from "@mui/material";
import { useQueryScope } from "@renderer/domains/session";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ContentDialog } from "@renderer/ui/common/ContentDialog";
import { EmptyListText } from "@renderer/ui/common/EmptyListText";
import type { McpServerInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { customizeQueries } from "../../queries/customizeQueries";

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
    <ContentDialog
      open
      title={t("settings.customize.mcp.dialogs.tools.title", { name: server.name })}
      onClose={onClose}
    >
      {isPending ? <CenteredSpinner /> : null}
      {error ? <Alert severity="error">{getErrorMessage(error)}</Alert> : null}
      {probe && probe.state !== "connected" ? (
        <Alert severity={probe.state === "needs-auth" ? "warning" : "error"} sx={{ mb: 2 }}>
          {t(`settings.customize.mcp.dialogs.tools.state.${probe.state === "needs-auth" ? "needsAuth" : "failed"}`)}
          {probe.error ? ` ${probe.error}` : ""}
        </Alert>
      ) : null}
      {probe?.state === "connected" && probe.tools.length === 0 ? (
        <EmptyListText>{t("settings.customize.mcp.dialogs.tools.empty")}</EmptyListText>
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
    </ContentDialog>
  );
}
