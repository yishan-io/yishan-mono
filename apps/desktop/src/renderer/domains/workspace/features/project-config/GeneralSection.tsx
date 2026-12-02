import { Box, FormControlLabel, IconButton, Stack, Switch, TextField, Tooltip, Typography } from "@mui/material";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import type { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { LuCircleHelp } from "react-icons/lu";
import { projectPath } from "../../projectRules";
import { ColorField } from "./ColorField";
import { IconField } from "./IconField";
import { PathField } from "./PathField";
import { ReadOnlyField } from "./ReadOnlyField";
import { TaskPrefixField } from "./TaskPrefixField";
import type { ConfigDraft } from "./useConfigDraft";

type Props = {
  project?: ProjectWithWorkspaces;
  draft: ConfigDraft;
  setDraft: Dispatch<SetStateAction<ConfigDraft>>;
  isSaving: boolean;
};

export function GeneralSection({ project, draft, setDraft, isSaving }: Props) {
  const { t } = useTranslation();
  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
          {t("project.config.repoName")}
        </Typography>
        <TextField
          disabled={isSaving}
          value={draft.name}
          onChange={(event) =>
            setDraft((previous) => ({
              ...previous,
              name: event.target.value,
            }))
          }
          fullWidth
          placeholder="-"
        />
      </Box>
      <ReadOnlyField label={t("project.config.gitUrl")} value={project?.repoUrl ?? ""} />
      <ReadOnlyField label={t("project.config.repoKey")} value={project?.repoKey ?? project?.id ?? ""} />
      {project ? (
        <TaskPrefixField projectId={project.id} taskPrefix={project.taskPrefix ?? null} disabled={isSaving} />
      ) : null}
      <PathField
        kind="local"
        draft={draft}
        isSaving={isSaving}
        setDraft={setDraft}
        savedPath={project ? projectPath(project).trim() : ""}
      />
      <Box>
        <Stack
          direction="row"
          spacing={0.5}
          sx={{
            alignItems: "center",
            mb: 1,
          }}
        >
          <Typography variant="body2" color="textSecondary">
            {t("project.config.context")}
          </Typography>
          <Tooltip title={t("project.config.contextHint")}>
            <IconButton aria-label={t("project.config.contextHelp")} sx={{ p: 0.25 }}>
              <LuCircleHelp size={14} />
            </IconButton>
          </Tooltip>
        </Stack>
        <FormControlLabel
          sx={{ ml: 0 }}
          control={
            <Switch
              checked={draft.contextEnabled}
              disabled={isSaving}
              onChange={(_event, checked) =>
                setDraft((previous) => ({
                  ...previous,
                  contextEnabled: checked,
                }))
              }
            />
          }
          label={draft.contextEnabled ? t("project.config.enabled") : t("project.config.disabled")}
        />
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
            display: "block",
            mt: 0.5,
          }}
        >
          {t("project.config.contextScope")}
        </Typography>
      </Box>
      <PathField kind="worktree" draft={draft} isSaving={isSaving} setDraft={setDraft} />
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
