import { Box, Button, CircularProgress, TableCell, TableRow, Tooltip, Typography } from "@mui/material";
import type { PiExtensionInfo } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { LuBadgeCheck, LuUser } from "react-icons/lu";

const LOCAL_FILE_SOURCE = "local file";

export type ExtensionOperation = "remove" | "update";

type ExtensionRowProps = {
  extension: PiExtensionInfo;
  /** The operation currently running on this extension, if any. */
  operation: ExtensionOperation | null;
  onUpdate: () => void;
  onRemove: () => void;
};

export function ExtensionRow({ extension, operation, onUpdate, onRemove }: ExtensionRowProps) {
  const { t } = useTranslation();
  const isLocalFile = extension.source === LOCAL_FILE_SOURCE;
  const isOperating = operation !== null;
  const isUpdating = operation === "update";

  return (
    <TableRow data-testid={`extension-row-${extension.name}`}>
      <TableCell>
        <Box>
          <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
            <Box component="span" sx={{ fontWeight: 600, wordBreak: "break-all" }}>
              {extension.name}
            </Box>
            {extension.official ? (
              <Tooltip title={t("settings.customize.extensions.official")}>
                <Box component="span" sx={{ display: "inline-flex", color: "primary.main" }}>
                  <LuBadgeCheck size={16} />
                </Box>
              </Tooltip>
            ) : (
              <Tooltip title={t("settings.customize.extensions.userInstalled")}>
                <Box component="span" sx={{ display: "inline-flex", color: "text.secondary" }}>
                  <LuUser size={16} />
                </Box>
              </Tooltip>
            )}
          </Box>
          {extension.description ? (
            <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
              {extension.description}
            </Typography>
          ) : null}
        </Box>
      </TableCell>
      <TableCell>
        {extension.version ? (
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <Typography variant="body2">{`v${extension.version}`}</Typography>
            {extension.hasUpdate && extension.latestVersion ? (
              <>
                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                  →
                </Typography>
                <Typography variant="body2" sx={{ color: "primary.main" }}>
                  {`v${extension.latestVersion}`}
                </Typography>
              </>
            ) : null}
          </Box>
        ) : null}
      </TableCell>
      <TableCell align="right">
        {!isLocalFile ? (
          <Box sx={{ display: "inline-flex", gap: 0.5 }}>
            {extension.hasUpdate ? (
              <Button
                size="small"
                disabled={isOperating}
                onClick={onUpdate}
                startIcon={isUpdating ? <CircularProgress size={14} color="inherit" /> : undefined}
              >
                {t(
                  isUpdating
                    ? "settings.customize.extensions.actions.updating"
                    : "settings.customize.extensions.actions.update",
                )}
              </Button>
            ) : null}
            {!extension.official ? (
              <Button size="small" color="error" disabled={isOperating || !extension.installed} onClick={onRemove}>
                {t("settings.customize.extensions.actions.remove")}
              </Button>
            ) : null}
          </Box>
        ) : null}
      </TableCell>
    </TableRow>
  );
}
