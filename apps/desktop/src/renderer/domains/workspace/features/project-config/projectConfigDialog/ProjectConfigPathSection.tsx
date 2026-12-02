import { Box, IconButton, InputAdornment, Stack, TextField, Tooltip, Typography } from "@mui/material";
import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import type { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { LuExternalLink, LuFolderOpen } from "react-icons/lu";
import type { ProjectConfigDraft } from "../useProjectConfigFormState";

type Props = {
  kind: "local" | "worktree";
  draft: ProjectConfigDraft;
  isSaving: boolean;
  setDraft: Dispatch<SetStateAction<ProjectConfigDraft>>;
  /** Saved checkout path; set for the local path, which can be opened in the file manager. */
  savedPath?: string;
};

/** Path controls keep the project checkout separate from the new-workspace root. */
export function ProjectConfigPathSection({ kind, draft, isSaving, setDraft, savedPath }: Props) {
  const { t } = useTranslation();
  const isLocal = kind === "local";
  const fieldLabel = t(isLocal ? "project.config.localPath" : "project.config.worktreeLocation");
  const pickerLabel = t(isLocal ? "project.config.chooseLocalFolder" : "project.config.chooseWorktreeFolder");
  const field = isLocal ? "localPath" : "worktreePath";

  const handlePickFolder = async () => {
    const selectedPath = await getDesktopHostBridge().window.pickFolder({ startingFolder: draft[field] || undefined });
    if (selectedPath) {
      setDraft((previous) => ({ ...previous, [field]: selectedPath }));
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
    <Box>
      <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
        {fieldLabel}
      </Typography>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
        <TextField
          value={draft[field]}
          disabled={isSaving}
          fullWidth
          onChange={(event) => setDraft((previous) => ({ ...previous, localPath: event.target.value }))}
          slotProps={{
            htmlInput: { "aria-label": fieldLabel },
            input: {
              readOnly: !isLocal,
              endAdornment: (
                <InputAdornment position="end">
                  <Tooltip title={t("project.form.chooseFolder")}>
                    <IconButton
                      size="medium"
                      edge="end"
                      aria-label={pickerLabel}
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
        {isLocal && (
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
        )}
      </Stack>
    </Box>
  );
}
