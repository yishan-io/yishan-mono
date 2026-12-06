import { Alert, Button, ButtonGroup, Checkbox, FormControlLabel, Menu, MenuItem, Stack } from "@mui/material";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown } from "react-icons/lu";
import { type MergeMethod, closePullRequest, mergePullRequest } from "../../mutations/pullRequestMutations";
import type { PullRequestTabDerivedState } from "./pullRequestTabState";

const MERGE_METHODS: { method: MergeMethod; labelKey: string }[] = [
  { method: "merge", labelKey: "workspace.pr.mergeCommit" },
  { method: "squash", labelKey: "workspace.pr.squashMerge" },
  { method: "rebase", labelKey: "workspace.pr.rebaseMerge" },
];

type Props = {
  workspaceId: string;
  /** The live pull request; undefined when only its recorded history is known. */
  pullRequest: WorkspacePullRequest | undefined;
  state: PullRequestTabDerivedState;
};

/** Merges or closes the open pull request. */
export function MergeControls({ workspaceId, pullRequest, state }: Props) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [mergeMethod, setMergeMethod] = useState<MergeMethod>("merge");
  const [deleteBranch, setDeleteBranch] = useState(true);
  const target = {
    workspaceId,
    pullRequest: pullRequest ?? {
      number: state.prNumber ?? 0,
      title: state.prTitle ?? "",
      url: state.prUrl ?? "",
      branch: state.prBranch ?? "",
      baseBranch: state.prBaseBranch ?? "",
      complete: false,
    },
  };
  const merge = useMutation({
    networkMode: "always",
    mutationFn: () => mergePullRequest({ ...target, method: mergeMethod, deleteBranch }),
  });
  const close = useMutation({ networkMode: "always", mutationFn: () => closePullRequest(target) });
  const error = merge.error ?? close.error;
  const clearErrors = () => {
    merge.reset();
    close.reset();
  };

  return (
    <>
      <Stack spacing={1} sx={{ pl: 3 }}>
        <Stack
          direction="row"
          spacing={1}
          sx={{
            alignItems: "center",
          }}
        >
          <ButtonGroup variant="contained" color="primary" size="small" disableElevation>
            <Button onClick={() => merge.mutate()} disabled={!state.mergeEnabled || merge.isPending}>
              {merge.isPending ? t("workspace.pr.merging") : t(`workspace.pr.${mergeMethod}`)}
            </Button>
            <Button
              onClick={(event) => setAnchorEl(event.currentTarget)}
              disabled={!state.mergeEnabled || merge.isPending}
              aria-label={t("workspace.pr.mergeMethod")}
              // The group gives every button a 40px minimum; the chevron needs only its icon's width.
              sx={{ "&.MuiButtonGroup-grouped": { minWidth: 0 }, px: 0.5 }}
            >
              <LuChevronDown size={14} />
            </Button>
          </ButtonGroup>
          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={() => setAnchorEl(null)}
            anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
            transformOrigin={{ vertical: "top", horizontal: "left" }}
          >
            {MERGE_METHODS.map(({ method, labelKey }) => (
              <MenuItem
                key={method}
                selected={method === mergeMethod}
                onClick={() => {
                  setMergeMethod(method);
                  setAnchorEl(null);
                }}
              >
                {t(labelKey)}
              </MenuItem>
            ))}
          </Menu>
          <Button size="small" onClick={() => close.mutate()} disabled={close.isPending}>
            {close.isPending ? t("workspace.pr.closing") : t("workspace.pr.close")}
          </Button>
        </Stack>
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={deleteBranch}
              onChange={(_, checked) => setDeleteBranch(checked)}
              disabled={!state.mergeEnabled || merge.isPending}
              sx={{ p: 0, mr: 1 }}
            />
          }
          label={t("workspace.pr.deleteBranch")}
          slotProps={{ typography: { variant: "caption", color: "textSecondary" } }}
          sx={{ mx: 0, alignSelf: "flex-start" }}
        />
      </Stack>
      {error ? (
        <Alert severity="error" variant="outlined" onClose={clearErrors} sx={{ fontSize: 12 }}>
          {error.message}
        </Alert>
      ) : null}
    </>
  );
}
