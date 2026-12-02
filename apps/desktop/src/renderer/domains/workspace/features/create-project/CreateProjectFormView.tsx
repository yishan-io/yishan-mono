import {
  Box,
  Button,
  ButtonGroup,
  CircularProgress,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { LuFolder, LuFolderOpen, LuGlobe } from "react-icons/lu";
import { useCreateProjectForm } from "./useCreateProjectForm";

type CreateProjectFormViewProps = {
  onCreated: () => void;
  onCancel?: () => void;
  submitLabel?: string;
  autoFocus?: boolean;
  onBusyChange?: (isBusy: boolean) => void;
};

/** Shared project creation form used by the dialog and first-project onboarding. */
export function CreateProjectFormView({
  onCreated,
  onCancel,
  submitLabel,
  autoFocus = true,
  onBusyChange,
}: CreateProjectFormViewProps) {
  const { t } = useTranslation();
  const {
    repoDraft,
    pathError,
    isCreating,
    isCreateDisabled,
    handlePickRepoFolder,
    handleSelectSource,
    handleLocationChange,
    handleNameChange,
    handleTaskPrefixChange,
    handleCreateRepo,
  } = useCreateProjectForm({ onCreated, onBusyChange });

  return (
    <Stack
      spacing={2}
      component="form"
      onSubmit={(event) => {
        event.preventDefault();
        handleCreateRepo();
      }}
    >
      <Box>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 1,
          }}
        >
          {t("project.form.source.label")}
        </Typography>
        <ButtonGroup size="small" fullWidth>
          <Button
            startIcon={<LuFolder size={14} />}
            variant={repoDraft.source === "local" ? "contained" : "outlined"}
            disabled={isCreating}
            onClick={() => handleSelectSource("local")}
          >
            {t("project.form.source.local")}
          </Button>
          <Button
            startIcon={<LuGlobe size={14} />}
            variant={repoDraft.source === "remote" ? "contained" : "outlined"}
            disabled={isCreating}
            onClick={() => handleSelectSource("remote")}
          >
            {t("project.form.source.remote")}
          </Button>
        </ButtonGroup>
      </Box>
      <Box>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 1,
          }}
        >
          {repoDraft.source === "local" ? t("project.form.path") : t("project.form.gitUrl")}
        </Typography>
        <TextField
          autoFocus={autoFocus}
          error={!!pathError}
          helperText={pathError}
          value={repoDraft.source === "local" ? repoDraft.path : repoDraft.gitUrl}
          disabled={isCreating}
          onChange={(event) => handleLocationChange(event.target.value)}
          fullWidth
          placeholder={repoDraft.source === "remote" ? "https://github.com/org/repo.git" : undefined}
          slotProps={
            repoDraft.source === "local"
              ? {
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <Tooltip title={t("project.form.chooseFolder")}>
                          <IconButton
                            size="medium"
                            edge="end"
                            aria-label={t("project.form.chooseFolder")}
                            disabled={isCreating}
                            onClick={handlePickRepoFolder}
                          >
                            <LuFolderOpen size={18} />
                          </IconButton>
                        </Tooltip>
                      </InputAdornment>
                    ),
                  },
                }
              : undefined
          }
        />
      </Box>
      <Box>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 1,
          }}
        >
          {t("project.form.name")}
        </Typography>
        <TextField
          disabled={isCreating}
          value={repoDraft.name}
          onChange={(event) => handleNameChange(event.target.value)}
          fullWidth
        />
      </Box>
      <Box>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 1,
          }}
        >
          {t("project.form.taskPrefix", { defaultValue: "Task prefix" })}
        </Typography>
        <TextField
          disabled={isCreating}
          slotProps={{
            htmlInput: {
              "aria-label": t("project.form.taskPrefix", { defaultValue: "Task prefix" }),
              maxLength: 5,
            },
          }}
          value={repoDraft.taskPrefix}
          onChange={(event) => handleTaskPrefixChange(event.target.value)}
          fullWidth
          helperText={t("project.form.taskPrefixHelp", { defaultValue: "3–5 uppercase letters. PERS is reserved." })}
        />
      </Box>
      <Stack
        direction="row"
        spacing={1}
        sx={{
          justifyContent: "flex-end",
        }}
      >
        {onCancel ? (
          <Button onClick={onCancel} disabled={isCreating}>
            {t("common.actions.cancel")}
          </Button>
        ) : null}
        <Button
          type="submit"
          variant="contained"
          disabled={isCreateDisabled || isCreating}
          startIcon={isCreating ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          {isCreating
            ? t("common.actions.creating", { defaultValue: "Creating..." })
            : (submitLabel ?? t("project.form.create"))}
        </Button>
      </Stack>
    </Stack>
  );
}
