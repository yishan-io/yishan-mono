import { IconButton, InputAdornment, TextField, ToggleButton, ToggleButtonGroup, Tooltip } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { LuFolder, LuFolderOpen, LuGlobe } from "react-icons/lu";
import type { useCreateProjectForm } from "./useCreateProjectForm";

type Props = {
  form: ReturnType<typeof useCreateProjectForm>;
  autoFocus?: boolean;
};

/** The fields of a new project: where it comes from, its name and its task prefix. */
export function CreateProjectFields({ form, autoFocus = true }: Props) {
  const { t } = useTranslation();
  const {
    repoDraft,
    isCreating,
    handlePickRepoFolder,
    handleSelectSource,
    handleLocationChange,
    handleNameChange,
    handleTaskPrefixChange,
  } = form;
  const isLocal = repoDraft.source === "local";

  return (
    <>
      <FormField label={t("project.form.source.label")}>
        <ToggleButtonGroup
          fullWidth
          exclusive
          size="small"
          value={isLocal ? "local" : "remote"}
          disabled={isCreating}
          onChange={(_event, source: "local" | "remote" | null) => {
            if (source) handleSelectSource(source);
          }}
          sx={{ "& .MuiToggleButton-root": { gap: 1 } }}
        >
          <ToggleButton value="local">
            <LuFolder size={14} />
            {t("project.form.source.local")}
          </ToggleButton>
          <ToggleButton value="remote">
            <LuGlobe size={14} />
            {t("project.form.source.remote")}
          </ToggleButton>
        </ToggleButtonGroup>
      </FormField>
      <FormField label={isLocal ? t("project.form.path") : t("project.form.gitUrl")}>
        {({ id }) => (
          <TextField
            id={id}
            autoFocus={autoFocus}
            value={isLocal ? repoDraft.path : repoDraft.gitUrl}
            disabled={isCreating}
            onChange={(event) => handleLocationChange(event.target.value)}
            fullWidth
            placeholder={isLocal ? undefined : "https://github.com/org/repo.git"}
            slotProps={
              isLocal
                ? {
                    input: {
                      endAdornment: (
                        <InputAdornment position="end">
                          <Tooltip title={t("project.form.chooseFolder")}>
                            <IconButton
                              edge="end"
                              aria-label={t("project.form.chooseFolder")}
                              disabled={isCreating}
                              onClick={handlePickRepoFolder}
                            >
                              <LuFolderOpen size={16} />
                            </IconButton>
                          </Tooltip>
                        </InputAdornment>
                      ),
                    },
                  }
                : undefined
            }
          />
        )}
      </FormField>
      <FormField label={t("project.form.name")}>
        {({ id }) => (
          <TextField
            id={id}
            disabled={isCreating}
            value={repoDraft.name}
            onChange={(event) => handleNameChange(event.target.value)}
            fullWidth
          />
        )}
      </FormField>
      <FormField label={t("project.form.taskPrefix")} help={t("project.form.taskPrefixHelp")}>
        {({ id }) => (
          <TextField
            id={id}
            disabled={isCreating}
            slotProps={{ htmlInput: { maxLength: 5 } }}
            value={repoDraft.taskPrefix}
            onChange={(event) => handleTaskPrefixChange(event.target.value)}
            fullWidth
          />
        )}
      </FormField>
    </>
  );
}
