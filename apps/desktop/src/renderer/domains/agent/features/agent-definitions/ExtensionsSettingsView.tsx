import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { call } from "@renderer/rpc";
import type { PiExtensionInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuBadgeCheck, LuUser } from "react-icons/lu";
import { CenteredSpinner } from "../../../../ui/components/CenteredSpinner";
import { SettingsCard } from "../../../../ui/components/SettingsPrimitives";
import { AddExtensionDialog } from "./AddExtensionDialog";
import { type ExtensionOperation, ExtensionRow } from "./ExtensionRow";

type OperatingExtension = {
  source: string;
  operation: ExtensionOperation;
};

const EXTENSION_TABLE_SX = {
  "& th": {
    fontWeight: 600,
    borderBottomColor: "divider",
  },
  "& th, & td": {
    borderBottomColor: "divider",
  },
  "& tbody tr:last-of-type td": {
    borderBottom: "none",
  },
  "& .MuiTableCell-body": {
    py: 1.25,
  },
};

/**
 * Lists installed pi extensions with official-vs-user classification and
 * supports install/update/remove through the daemon (pi CLI under the hood).
 */
export function ExtensionsSettingsView() {
  const { t } = useTranslation();
  const isMountedRef = useRef(true);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [extensions, setExtensions] = useState<PiExtensionInfo[]>([]);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [operatingExtension, setOperatingExtension] = useState<OperatingExtension | null>(null);
  const [removeCandidate, setRemoveCandidate] = useState<PiExtensionInfo | null>(null);
  const [snackbar, setSnackbar] = useState<string | null>(null);

  const loadExtensions = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const { extensions: result } = await call("customize.extensions.list");
      if (!isMountedRef.current) return;
      setExtensions(result);
    } catch (error) {
      if (!isMountedRef.current) return;
      setLoadError(getErrorMessage(error));
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadExtensions();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadExtensions]);

  const runOperation = useCallback(
    async (
      source: string,
      operation: ExtensionOperation,
      executeOperation: () => Promise<unknown>,
      successKey: string,
    ) => {
      setOperatingExtension({ source, operation });
      try {
        await executeOperation();
        setSnackbar(t(successKey));
      } catch (error) {
        setSnackbar(getErrorMessage(error));
      } finally {
        setOperatingExtension(null);
      }
      void loadExtensions();
    },
    [loadExtensions, t],
  );

  return (
    <Box data-testid="extensions-settings-panel">
      <SettingsCard>
        <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 1.5 }}>
          <Button
            onClick={() => {
              setIsAddDialogOpen(true);
            }}
            data-testid="add-extension-button"
          >
            {t("settings.customize.extensions.actions.add")}
          </Button>
        </Box>
        {isLoading ? (
          <CenteredSpinner />
        ) : (
          <>
            {loadError ? (
              <Alert severity="error" sx={{ mb: 2 }}>
                {loadError}
              </Alert>
            ) : null}
            <Table size="small" sx={EXTENSION_TABLE_SX}>
              <TableHead>
                <TableRow>
                  <TableCell>{t("settings.customize.extensions.columns.name")}</TableCell>
                  <TableCell>{t("settings.customize.extensions.columns.version")}</TableCell>
                  <TableCell align="right" />
                </TableRow>
              </TableHead>
              <TableBody>
                {extensions.length === 0 && !loadError ? (
                  <TableRow>
                    <TableCell colSpan={3}>
                      <Typography variant="body2" sx={{ color: "text.secondary", py: 1 }}>
                        {t("settings.customize.extensions.empty")}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  extensions.map((extension) => {
                    return (
                      <ExtensionRow
                        key={extension.source}
                        extension={extension}
                        operation={
                          operatingExtension?.source === extension.source ? operatingExtension.operation : null
                        }
                        onUpdate={() =>
                          void runOperation(
                            extension.source,
                            "update",
                            () => call("customize.extensions.update", { source: extension.source }),
                            "settings.customize.extensions.messages.updated",
                          )
                        }
                        onRemove={() => {
                          setRemoveCandidate(extension);
                        }}
                      />
                    );
                  })
                )}
              </TableBody>
            </Table>
          </>
        )}
      </SettingsCard>

      {isAddDialogOpen ? (
        <AddExtensionDialog
          onClose={() => {
            setIsAddDialogOpen(false);
          }}
          onInstalled={() => {
            setSnackbar(t("settings.customize.extensions.messages.installed"));
            void loadExtensions();
          }}
        />
      ) : null}

      {removeCandidate ? (
        <Dialog
          open
          onClose={() => {
            setRemoveCandidate(null);
          }}
          maxWidth="xs"
          fullWidth
        >
          <DialogTitle>{t("settings.customize.extensions.dialogs.remove.title")}</DialogTitle>
          <DialogContent dividers>
            <Typography variant="body2">
              {t("settings.customize.extensions.dialogs.remove.description", { name: removeCandidate.name })}
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button
              color="inherit"
              onClick={() => {
                setRemoveCandidate(null);
              }}
            >
              {t("common.actions.cancel")}
            </Button>
            <Button
              color="error"
              variant="contained"
              onClick={() => {
                const candidate = removeCandidate;
                setRemoveCandidate(null);
                void runOperation(
                  candidate.source,
                  "remove",
                  () => call("customize.extensions.remove", { source: candidate.source }),
                  "settings.customize.extensions.messages.removed",
                );
              }}
            >
              {t("settings.customize.extensions.dialogs.remove.confirm")}
            </Button>
          </DialogActions>
        </Dialog>
      ) : null}

      <Snackbar
        open={snackbar !== null}
        autoHideDuration={4000}
        onClose={() => {
          setSnackbar(null);
        }}
        message={snackbar ?? ""}
      />
    </Box>
  );
}
