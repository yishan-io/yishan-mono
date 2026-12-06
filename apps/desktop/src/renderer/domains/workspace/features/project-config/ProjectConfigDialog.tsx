import { Box, Stack } from "@mui/material";
import { useDialogRegistration } from "@renderer/app/contracts/dialogs";
import { FormDialog } from "@renderer/ui/common/FormDialog";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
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
export function ProjectConfigDialog({ project, onClose }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useConfigDraft(project);
  const { isSaving, saveError, save } = useSaveConfig(project, draft, onClose);
  const [activeSection, setActiveSection] = useState<SectionId>("general");

  useDialogRegistration(true);

  const sectionItems = useMemo(() => getSectionItems(t), [t]);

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
        <SectionNav activeSection={activeSection} items={sectionItems} onSelect={setActiveSection} />
        <Box sx={{ flex: 1, overflow: "auto", p: 2.5 }}>
          {activeSection === "general" && (
            <GeneralSection project={project} draft={draft} setDraft={setDraft} isSaving={isSaving} />
          )}
          {activeSection === "scripts" && <ScriptsSection draft={draft} isSaving={isSaving} setDraft={setDraft} />}
          {activeSection === "commands" && <CommandsSection draft={draft} isSaving={isSaving} setDraft={setDraft} />}
        </Box>
      </Stack>
    </FormDialog>
  );
}
