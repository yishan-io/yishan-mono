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
      <Stack spacing={0.75}>
        <Stack
          direction="row"
          spacing={0.75}
          sx={{
            alignItems: "center",
          }}
        >
          <ButtonGroup variant="contained" size="small" sx={{ fontSize: 13 }}>
            <Button
              onClick={() => merge.mutate()}
              disabled={!state.mergeEnabled || merge.isPending}
              sx={{ fontSize: 13, px: 1.5, py: 0.25, lineHeight: 1.5 }}
            >
              {merge.isPending ? t("workspace.pr.merging") : t(`workspace.pr.${mergeMethod}`)}
            </Button>
            <Button
              onClick={(event) => setAnchorEl(event.currentTarget)}
              disabled={!state.mergeEnabled || merge.isPending}
              sx={{ minWidth: 24, px: 0.5, py: 0.25 }}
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
          <Button
            size="small"
            onClick={() => close.mutate()}
            disabled={close.isPending}
            sx={{ fontSize: 13, px: 1.5, py: 0.25, lineHeight: 1.5, minWidth: 0 }}
          >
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
              sx={{ py: 0 }}
            />
          }
          label={t("workspace.pr.deleteBranch")}
          sx={{ mx: 0, "& .MuiFormControlLabel-label": { fontSize: 12 } }}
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
