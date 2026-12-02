import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
} from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { getDefaultWorktreeLocation } from "../../daemon/projectDaemonClient";
import { isFolderWorkspace } from "../../local-folder";
import { useProjects } from "../../state/projectLookups";
import { useWorkspaces } from "../../state/workspaceLookups";
import { resolveWorkspaceProjectId } from "../../workspaceTypes";
import { CommandsSection } from "./CommandsSection";
import { GeneralSection } from "./GeneralSection";
import { ScriptsSection } from "./ScriptsSection";
import { SectionNav } from "./SectionNav";
import { type SectionId, getSectionItems } from "./configSections";
import { useConfigDraft } from "./useConfigDraft";
import { useSaveConfig } from "./useSaveConfig";

type Props = {
  open: boolean;
  repoId: string;
  onClose: () => void;
};

export function ProjectConfigDialogView({ open, repoId, onClose }: Props) {
  const { t } = useTranslation();
  const projects = useProjects();
  const workspaces = useWorkspaces();
  const { repo, draft, setDraft } = useConfigDraft({ open, repoId, projects, getDefaultWorktreeLocation });
  const { isSaving, saveError, handleSave } = useSaveConfig({ open, repo, draft, onClose });
  const [activeSection, setActiveSection] = useState<SectionId>("general");
  const isFolderWorkspaceConfig = workspaces.some(
    (workspace) =>
      (resolveWorkspaceProjectId(workspace) === repoId || workspace.id === repoId) && isFolderWorkspace(workspace),
  );
  const displayedSection = isFolderWorkspaceConfig && activeSection === "scripts" ? "general" : activeSection;

  useDialogRegistration(open);

  const sectionItems = useMemo(() => getSectionItems(t, !isFolderWorkspaceConfig), [isFolderWorkspaceConfig, t]);

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (isSaving) {
          return;
        }
        onClose();
      }}
      fullWidth
      maxWidth="md"
    >
      <DialogTitle>{t("project.actions.config")}</DialogTitle>
      <DialogContent sx={{ p: 0 }}>
        <Stack direction="row" sx={{ minHeight: 420 }}>
          <SectionNav activeSection={displayedSection} items={sectionItems} onSelect={setActiveSection} />
          <Box sx={{ flex: 1, overflow: "auto", p: 2.5 }}>
            {displayedSection === "general" && (
              <GeneralSection project={repo} draft={draft} setDraft={setDraft} isSaving={isSaving} />
            )}
            {displayedSection === "scripts" && !isFolderWorkspaceConfig && (
              <ScriptsSection draft={draft} isSaving={isSaving} setDraft={setDraft} />
            )}
            {displayedSection === "commands" && (
              <CommandsSection draft={draft} isSaving={isSaving} setDraft={setDraft} />
            )}
          </Box>
        </Stack>
      </DialogContent>
      {saveError !== null && (
        <Alert severity="error" sx={{ mx: 2.5, mt: 1 }}>
          {t("project.config.saveFailed", { message: saveError })}
        </Alert>
      )}
      <DialogActions>
        <Button onClick={onClose} disabled={isSaving}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={!repo || isSaving}
          startIcon={isSaving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          {isSaving ? t("common.actions.saving", { defaultValue: "Saving..." }) : t("common.actions.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
