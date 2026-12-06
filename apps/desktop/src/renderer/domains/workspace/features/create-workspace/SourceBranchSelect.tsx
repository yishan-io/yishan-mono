import { Box, CircularProgress, InputAdornment, Popover, TextField, Typography } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { SelectChevron } from "@renderer/ui/common/SelectChevron";
import { BranchDropdown, type BranchDropdownGroups } from "@renderer/ui/git/BranchDropdown";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuFolderGit2, LuGitBranch } from "react-icons/lu";

type Props = {
  groups: BranchDropdownGroups;
  value: string;
  isLoading: boolean;
  disabled: boolean;
  onChange: (branch: string) => void;
};

/** Selects the branch the new workspace starts from. */
export function SourceBranchSelect({ groups, value, isLoading, disabled, onChange }: Props) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const isWorktree = groups.worktreeBranches.includes(value);

  return (
    <Box sx={{ flex: 1 }}>
      <FormField label={t("workspace.create.sourceBranch")}>
        {({ id }) => (
          <>
            <TextField
              id={id}
              fullWidth
              value={value}
              onClick={(event) => {
                if (disabled) {
                  return;
                }
                setAnchorEl(event.currentTarget);
              }}
              disabled={disabled}
              slotProps={{
                input: {
                  readOnly: true,
                  startAdornment: (
                    <InputAdornment position="start" sx={{ mr: 0.75 }}>
                      {isWorktree ? (
                        <LuFolderGit2 size={14} color="currentColor" />
                      ) : (
                        <LuGitBranch size={14} color="currentColor" />
                      )}
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end" sx={{ ml: 0.5, color: "text.secondary" }}>
                      {isLoading ? <CircularProgress size={14} /> : <SelectChevron />}
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Popover
              open={Boolean(anchorEl)}
              anchorEl={anchorEl}
              onClose={() => setAnchorEl(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
              transformOrigin={{ vertical: "top", horizontal: "left" }}
              disableRestoreFocus
              slotProps={{
                paper: {
                  sx: {
                    minWidth: 250,
                    maxWidth: 350,
                    mt: 0.5,
                  },
                },
              }}
            >
              {isLoading ? (
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", py: 3, px: 2, gap: 1 }}>
                  <CircularProgress size={14} />
                  <Typography variant="caption" color="textSecondary">
                    {t("workspace.create.loadingBranches")}
                  </Typography>
                </Box>
              ) : (
                <BranchDropdown
                  groups={groups}
                  selectedValue={value}
                  onSelect={(branch) => {
                    setAnchorEl(null);
                    onChange(branch);
                  }}
                />
              )}
            </Popover>
          </>
        )}
      </FormField>
    </Box>
  );
}
