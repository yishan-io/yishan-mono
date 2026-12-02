import { Box, FormControlLabel, IconButton, Stack, Switch, TextField, Tooltip, Typography } from "@mui/material";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import type { Dispatch, SetStateAction } from "react";
import { LuCircleHelp } from "react-icons/lu";
import { projectPath } from "../../../projectRules";
import type { ProjectConfigDraft } from "../useProjectConfigFormState";
import { ColorField } from "./ColorField";
import { IconField } from "./IconField";
import { ProjectConfigPathSection } from "./ProjectConfigPathSection";
import { ReadOnlyField } from "./ReadOnlyField";
import { TaskPrefixField } from "./TaskPrefixField";

type Props = {
  project?: ProjectWithWorkspaces;
  draft: ProjectConfigDraft;
  setDraft: Dispatch<SetStateAction<ProjectConfigDraft>>;
  isSaving: boolean;
};

export function ProjectConfigGeneralSection({ project, draft, setDraft, isSaving }: Props) {
  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
          Repo name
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
      <ReadOnlyField label="Git URL" value={project?.repoUrl ?? ""} />
      <ReadOnlyField label="Repo key" value={project?.repoKey ?? project?.id ?? ""} />
      {project ? (
        <TaskPrefixField projectId={project.id} taskPrefix={project.taskPrefix ?? null} disabled={isSaving} />
      ) : null}
      <ProjectConfigPathSection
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
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
            }}
          >
            Context
          </Typography>
          <Tooltip title="Context stores repo-specific notes and guidance (briefs, decisions, references) outside the git repo so agents can reuse it across workspaces. This switch controls whether Yishan maintains the .my-context link in this project's workspaces.">
            <IconButton aria-label="What is context?" sx={{ p: 0.25 }}>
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
          label={draft.contextEnabled ? "Enabled" : "Disabled"}
        />
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
            display: "block",
            mt: 0.5,
          }}
        >
          Toggling applies to all current workspaces and future ones.
        </Typography>
      </Box>
      <ProjectConfigPathSection kind="worktree" draft={draft} isSaving={isSaving} setDraft={setDraft} />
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
