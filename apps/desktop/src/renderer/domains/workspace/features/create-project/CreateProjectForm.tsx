import { Alert, Button, Stack } from "@mui/material";
import { useTranslation } from "react-i18next";
import { CreateProjectFields } from "./CreateProjectFields";
import { useCreateProjectForm } from "./useCreateProjectForm";

type Props = {
  onCreated: () => void;
  submitLabel?: string;
  autoFocus?: boolean;
};

/** The project creation form on its own page, for first-project onboarding. */
export function CreateProjectForm({ onCreated, submitLabel, autoFocus = true }: Props) {
  const { t } = useTranslation();
  const form = useCreateProjectForm({ onCreated });

  return (
    <Stack
      spacing={2}
      component="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        form.handleCreateRepo();
      }}
    >
      <CreateProjectFields form={form} autoFocus={autoFocus} />
      {form.error ? <Alert severity="error">{form.error}</Alert> : null}
      <Button
        color="primary"
        type="submit"
        variant="contained"
        disabled={form.isCreateDisabled}
        loading={form.isCreating}
        sx={{ alignSelf: "flex-end" }}
      >
        {submitLabel ?? t("project.form.create")}
      </Button>
    </Stack>
  );
}
