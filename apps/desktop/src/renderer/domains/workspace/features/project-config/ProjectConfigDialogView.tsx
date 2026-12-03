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
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { isFolderWorkspace } from "../../project/localFolder";
import { resolveWorkspaceProjectId } from "../../project/workspaceProject";
import { useWorkspaces } from "../../state/workspaceLookups";
import { CommandsSection } from "./CommandsSection";
import { GeneralSection } from "./GeneralSection";
import { ScriptsSection } from "./ScriptsSection";
import { SectionNav } from "./SectionNav";
import { type SectionId, getSectionItems } from "./configSections";
import { useConfigDraft } from "./useConfigDraft";
import { useSaveConfig } from "./useSaveConfig";

type Props = {
  project: ProjectWithWorkspaces;
  onClose: () => void;
};

/** The dialog that edits a project's config. */
export function ProjectConfigDialogView({ project, onClose }: Props) {
  const { t } = useTranslation();
  const workspaces = useWorkspaces();
  const [draft, setDraft] = useConfigDraft(project);
  const { isSaving, saveError, save } = useSaveConfig(project, draft, onClose);
  const [activeSection, setActiveSection] = useState<SectionId>("general");
  const isFolderWorkspaceConfig = workspaces.some(
    (workspace) =>
      (resolveWorkspaceProjectId(workspace) === project.id || workspace.id === project.id) &&
      isFolderWorkspace(workspace),
  );
  const displayedSection = isFolderWorkspaceConfig && activeSection === "scripts" ? "general" : activeSection;

  useDialogRegistration(true);

  const sectionItems = useMemo(() => getSectionItems(t, !isFolderWorkspaceConfig), [isFolderWorkspaceConfig, t]);

  return (
    <Dialog open onClose={isSaving ? undefined : onClose} fullWidth maxWidth="md">
      <DialogTitle>{t("project.actions.config")}</DialogTitle>
      <DialogContent sx={{ p: 0 }}>
        <Stack direction="row" sx={{ minHeight: 420 }}>
          <SectionNav activeSection={displayedSection} items={sectionItems} onSelect={setActiveSection} />
          <Box sx={{ flex: 1, overflow: "auto", p: 2.5 }}>
            {displayedSection === "general" && (
              <GeneralSection project={project} draft={draft} setDraft={setDraft} isSaving={isSaving} />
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
          onClick={save}
          disabled={isSaving}
          startIcon={isSaving ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          {isSaving ? t("common.actions.saving") : t("common.actions.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
