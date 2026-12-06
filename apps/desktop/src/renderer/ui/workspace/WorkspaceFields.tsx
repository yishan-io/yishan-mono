import { Box, InputAdornment, Stack, TextField } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { useTranslation } from "react-i18next";
import { LuGitBranch } from "react-icons/lu";

type WorkspaceFieldsProps = {
  name: string;
  onNameChange: (name: string) => void;
  targetBranch: string;
  branchInputPlaceholder: string;
  onTargetBranchChange: (branch: string) => void;
};

/** Renders shared workspace name and target-branch inputs for create and rename modes. */
export function WorkspaceFields({
  name,
  onNameChange,
  targetBranch,
  branchInputPlaceholder,
  onTargetBranchChange,
}: WorkspaceFieldsProps) {
  const { t } = useTranslation();

  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
      <Box sx={{ flex: 1 }}>
        <FormField label={t("workspace.create.nameLabel")}>
          {({ id }) => (
            <TextField id={id} value={name} onChange={(event) => onNameChange(event.target.value)} fullWidth />
          )}
        </FormField>
      </Box>
      <Box sx={{ flex: 1 }}>
        <FormField label={t("workspace.create.branchLabel")}>
          {({ id }) => (
            <TextField
              id={id}
              fullWidth
              placeholder={branchInputPlaceholder}
              value={targetBranch}
              onChange={(event) => onTargetBranchChange(event.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start" sx={{ mr: 0.75 }}>
                      <LuGitBranch size={14} color="currentColor" />
                    </InputAdornment>
                  ),
                },
              }}
            />
          )}
        </FormField>
      </Box>
    </Stack>
  );
}
