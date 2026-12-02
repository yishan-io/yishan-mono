import { Box, Button, CircularProgress, TableCell, TableRow, Typography } from "@mui/material";
import { OriginBadge } from "@renderer/ui/agent/OriginBadge";
import { SettingsActionsCell, SettingsItemCell } from "@renderer/ui/settings/SettingsTable";
import type { PiExtensionInfo } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";

const LOCAL_FILE_SOURCE = "local file";

type ExtensionRowProps = {
  extension: PiExtensionInfo;
  /** An action on this extension is running. */
  isBusy: boolean;
  isUpdating: boolean;
  onUpdate: () => void;
  onRemove: () => void;
};

export function ExtensionRow({ extension, isBusy, isUpdating, onUpdate, onRemove }: ExtensionRowProps) {
  const { t } = useTranslation();
  const isLocalFile = extension.source === LOCAL_FILE_SOURCE;

  return (
    <TableRow data-testid={`extension-row-${extension.name}`}>
      <SettingsItemCell
        name={extension.name}
        badges={
          <OriginBadge
            official={extension.official}
            label={t(
              extension.official
                ? "settings.customize.extensions.official"
                : "settings.customize.extensions.userInstalled",
            )}
          />
        }
        details={[extension.description]}
      />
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
      <SettingsActionsCell>
        {!isLocalFile ? (
          <>
            {extension.hasUpdate ? (
              <Button
                size="small"
                disabled={isBusy}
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
              <Button size="small" color="error" disabled={isBusy || !extension.installed} onClick={onRemove}>
                {t("settings.customize.extensions.actions.remove")}
              </Button>
            ) : null}
          </>
        ) : null}
      </SettingsActionsCell>
    </TableRow>
  );
}
