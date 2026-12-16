import { Box, Stack } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import { SideNav } from "@renderer/ui/common/SideNav";
import type { ProjectWithWorkspaces } from "@yishan-io/core/daemon/generated";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { isGitProject } from "../../queries/projectLookups";
import { CommandsSection } from "./CommandsSection";
import { getSectionItems, type SectionId } from "./configSections";
import { GeneralSection } from "./GeneralSection";
import { ScriptsSection } from "./ScriptsSection";
import { useConfigDraft } from "./useConfigDraft";
import { useSaveConfig } from "./useSaveConfig";

type Props = {
  project: ProjectWithWorkspaces;
  onClose: () => void;
};

/** The dialog that edits a project's config. */
export function ProjectConfigDialog({ project, onClose }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useConfigDraft(project);
  const { isSaving, saveError, save } = useSaveConfig(project, draft, onClose);
  const [activeSection, setActiveSection] = useState<SectionId>("general");

  useDialogRegistration(true);

  const isGit = isGitProject(project);
  const sectionItems = useMemo(() => getSectionItems(t, isGit), [t, isGit]);

  return (
    <FormDialog
      open
      title={t("project.actions.config")}
      error={saveError !== null ? t("project.config.saveFailed", { message: saveError }) : null}
      submitLabel={t("common.actions.save")}
      busy={isSaving}
      maxWidth="md"
      flush
      onSubmit={save}
      onClose={onClose}
    >
      <Stack direction="row" sx={{ minHeight: 420 }}>
        <Box sx={{ width: 220, flexShrink: 0, borderRight: 1, borderColor: "divider", p: 1 }}>
          <SideNav
            items={sectionItems.map((item) => ({ ...item, selected: item.id === activeSection }))}
            onSelect={(id) => setActiveSection(id as SectionId)}
          />
        </Box>
        <Box sx={{ flex: 1, overflow: "auto", p: 2.5 }}>
          {activeSection === "general" && (
            <GeneralSection project={project} draft={draft} setDraft={setDraft} isSaving={isSaving} onLeave={onClose} />
          )}
          {activeSection === "scripts" && <ScriptsSection draft={draft} isSaving={isSaving} setDraft={setDraft} />}
          {activeSection === "commands" && <CommandsSection draft={draft} isSaving={isSaving} setDraft={setDraft} />}
        </Box>
      </Stack>
    </FormDialog>
  );
}
