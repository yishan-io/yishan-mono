import { Box, IconButton, InputAdornment, Stack, TextField, Tooltip } from "@mui/material";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { FormField } from "@renderer/ui/common/FormField";
import type { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { LuExternalLink, LuFolderOpen } from "react-icons/lu";
import type { ConfigDraft } from "./useConfigDraft";

type Props = {
  draft: ConfigDraft;
  isSaving: boolean;
  setDraft: Dispatch<SetStateAction<ConfigDraft>>;
  /** The saved checkout path, which can be opened in the file manager. */
  savedPath: string;
};

/** Edits the project's checkout path, and opens the saved one in the file manager. */
export function PathField({ draft, isSaving, setDraft, savedPath }: Props) {
  const { t } = useTranslation();
  const fieldLabel = t("project.config.localPath");

  const handlePickFolder = async () => {
    const selectedPath = await getDesktopHostBridge().window.pickFolder({
      startingFolder: draft.localPath || undefined,
    });
    if (selectedPath) {
      setDraft((previous) => ({ ...previous, localPath: selectedPath }));
    }
  };

  const handleOpen = async () => {
    if (!savedPath) {
      return;
    }

    try {
      await getDesktopHostBridge().apps.openEntry({
        workspaceWorktreePath: savedPath,
        appId: "system-file-manager",
      });
    } catch (error) {
      console.error("Failed to open repository local path in file manager", error);
    }
  };

  return (
    <FormField label={fieldLabel}>
      {({ id }) => (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
          <TextField
            id={id}
            value={draft.localPath}
            disabled={isSaving}
            fullWidth
            onChange={(event) => setDraft((previous) => ({ ...previous, localPath: event.target.value }))}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <Tooltip title={t("project.form.chooseFolder")}>
                      <IconButton
                        size="medium"
                        edge="end"
                        aria-label={t("project.config.chooseLocalFolder")}
                        disabled={isSaving}
                        onClick={() => void handlePickFolder()}
                      >
                        <LuFolderOpen size={18} />
                      </IconButton>
                    </Tooltip>
                  </InputAdornment>
                ),
              },
            }}
          />

          <Tooltip title={t("project.config.openLocalPath")}>
            <Box component="span">
              <IconButton
                aria-label={t("project.config.openLocalPath")}
                disabled={isSaving || !savedPath}
                onClick={() => void handleOpen()}
              >
                <LuExternalLink size={14} />
              </IconButton>
            </Box>
          </Tooltip>
        </Stack>
      )}
    </FormField>
  );
}
