import { FormDialog } from "@renderer/ui/common/FormDialog";
import { FormField } from "@renderer/ui/common/FormField";
import { ProjectField, type ProjectFieldOption } from "@renderer/ui/project/ProjectField";
import { useState } from "react";
import { useTranslation } from "react-i18next";

type Props = {
  /** The projects that follow the default, so far. */
  options: readonly ProjectFieldOption[];
  onSubmit: (projectId: string) => void;
  onClose: () => void;
};

/** Asks which project should get limits of its own. */
export function SetUpProjectDialog({ options, onSubmit, onClose }: Props) {
  const { t } = useTranslation();
  const [projectId, setProjectId] = useState<string | null>(null);

  return (
    <FormDialog
      open
      title={t("settings.agentLimits.projects.setUp")}
      submitLabel={t("settings.agentLimits.projects.submit")}
      canSubmit={projectId !== null}
      maxWidth="xs"
      onSubmit={() => {
        if (projectId) onSubmit(projectId);
      }}
      onClose={onClose}
    >
      <FormField label={t("settings.agentLimits.projects.field")} help={t("settings.agentLimits.projects.help")}>
        {({ id }) => <ProjectField id={id} options={options} value={projectId} onChange={setProjectId} />}
      </FormField>
    </FormDialog>
  );
}
