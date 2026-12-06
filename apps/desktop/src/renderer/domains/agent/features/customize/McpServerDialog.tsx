import { Box, TextField } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import { FieldLabel } from "@renderer/ui/common/FieldLabel";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import type { McpServerInfo } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatMcpServerConfig, parseMcpServerConfig } from "./mcpServerConfig";

type McpServerDialogProps = {
  /** The server to edit; none adds one. */
  server?: McpServerInfo;
  onClose: () => void;
  onSaved: () => void;
};

const NEW_SERVER_CONFIG = '{\n  "command": "",\n  "args": []\n}';
const CONFIG_INPUT_SX = { fontFamily: "monospace", fontSize: "0.8rem" };

/** Adds a server to the user's mcp.json or edits its entry, as the JSON the file holds. */
export function McpServerDialog({ server, onClose, onSaved }: McpServerDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(server?.name ?? "");
  const [config, setConfig] = useState(server ? formatMcpServerConfig(server.config) : NEW_SERVER_CONFIG);
  const { mutate, isPending, error } = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      if (!name.trim()) throw new Error(t("settings.customize.mcp.errors.nameRequired"));
      const parsed = parseMcpServerConfig(config);
      if (!parsed) throw new Error(t("settings.customize.mcp.errors.configNotObject"));
      await daemonClient.call("agentSession.mcpSaveServer", { server: name.trim(), config: parsed });
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });

  return (
    <FormDialog
      open
      title={t(`settings.customize.mcp.dialogs.${server ? "edit" : "add"}.title`)}
      error={error ? getErrorMessage(error) : null}
      submitLabel={t("settings.customize.mcp.actions.save")}
      busy={isPending}
      maxWidth="md"
      onSubmit={mutate}
      onClose={onClose}
    >
      <Box>
        <FieldLabel>{t("settings.customize.mcp.dialogs.nameLabel")}</FieldLabel>
        <TextField
          autoFocus={!server}
          fullWidth
          disabled={Boolean(server)}
          value={name}
          onChange={(event) => setName(event.target.value)}
          helperText={t("settings.customize.mcp.dialogs.nameHelp")}
          slotProps={{ htmlInput: { "aria-label": t("settings.customize.mcp.dialogs.nameLabel") } }}
        />
      </Box>
      <Box>
        <FieldLabel>{t("settings.customize.mcp.dialogs.configLabel")}</FieldLabel>
        <TextField
          fullWidth
          multiline
          minRows={8}
          value={config}
          onChange={(event) => setConfig(event.target.value)}
          helperText={t("settings.customize.mcp.dialogs.configHelp")}
          slotProps={{
            htmlInput: { "aria-label": t("settings.customize.mcp.dialogs.configLabel"), spellCheck: false },
            input: { sx: CONFIG_INPUT_SX },
          }}
        />
      </Box>
    </FormDialog>
  );
}
