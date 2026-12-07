import { Stack, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { SwitchField } from "@renderer/ui/common/SwitchField";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import type { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { projectPrimaryWorkspace } from "../../queries/projectLookups";
import { ColorField } from "./ColorField";
import { IconField } from "./IconField";
import { PathField } from "./PathField";
import { ReadOnlyField } from "./ReadOnlyField";
import { TaskPrefixField } from "./TaskPrefixField";
import type { ConfigDraft } from "./useConfigDraft";

type Props = {
  project: ProjectWithWorkspaces;
  draft: ConfigDraft;
  setDraft: Dispatch<SetStateAction<ConfigDraft>>;
  isSaving: boolean;
};

export function GeneralSection({ project, draft, setDraft, isSaving }: Props) {
  const { t } = useTranslation();
  return (
    <Stack spacing={2}>
      <FormField label={t("project.config.repoName")}>
        {({ id }) => (
          <TextField
            id={id}
            disabled={isSaving}
            value={draft.name}
            onChange={(event) => setDraft((previous) => ({ ...previous, name: event.target.value }))}
            fullWidth
          />
        )}
      </FormField>
      <ReadOnlyField label={t("project.config.gitUrl")} value={project.repoUrl ?? ""} />
      <ReadOnlyField label={t("project.config.repoKey")} value={project.repoKey ?? project.id ?? ""} />
      <TaskPrefixField projectId={project.id} taskPrefix={project.taskPrefix ?? null} disabled={isSaving} />
      <PathField
        draft={draft}
        isSaving={isSaving}
        setDraft={setDraft}
        savedPath={projectPrimaryWorkspace(project)?.localPath ?? ""}
      />
      <SwitchField
        label={t("project.config.context")}
        help={`${t("project.config.contextHint")} ${t("project.config.contextScope")}`}
        checked={draft.contextEnabled}
        disabled={isSaving}
        onChange={(checked) => setDraft((previous) => ({ ...previous, contextEnabled: checked }))}
      />
      <Stack direction="row" spacing={2}>
        <IconField
          icon={draft.icon}
          disabled={isSaving}
          onChange={(icon) => setDraft((previous) => ({ ...previous, icon }))}
        />
        <ColorField
          color={draft.color}
          disabled={isSaving}
          onChange={(color) => setDraft((previous) => ({ ...previous, color }))}
        />
      </Stack>
    </Stack>
  );
}
