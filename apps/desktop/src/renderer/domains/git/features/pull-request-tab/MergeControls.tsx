import { Alert, Box, Button, Divider, Menu, MenuItem, Stack } from "@mui/material";
import { MenuCheck } from "@renderer/ui/common/MenuCheck";
import { useMutation } from "@tanstack/react-query";
import type { WorkspacePullRequest } from "@yishan-io/core/daemon/generated";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown } from "react-icons/lu";
import { closePullRequest, type MergeMethod, mergePullRequest } from "../../mutations/pullRequestMutations";
import { PULL_REQUEST_INSET } from "./PullRequestSection";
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
  /** The pane's one solid action, at the end of the row. */
  trailing?: ReactNode;
};

/** Merges or closes the open pull request. */
export function MergeControls({ workspaceId, pullRequest, state, trailing }: Props) {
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
  const mergeDisabled = !state.mergeEnabled || merge.isPending;
  const error = merge.error ?? close.error;
  const clearErrors = () => {
    merge.reset();
    close.reset();
  };

  return (
    <>
      <Stack direction="row" spacing={1} sx={{ pl: PULL_REQUEST_INSET, alignItems: "center" }}>
        {/* One split control in the primary colour, outlined: the pane's solid button stays the trailing action. */}
        <Box
          sx={{
            display: "flex",
            alignItems: "stretch",
            border: 1,
            borderColor: mergeDisabled ? "divider" : "primary.main",
            borderRadius: 1,
            overflow: "hidden",
            "& .MuiButton-root": { borderRadius: 0 },
          }}
        >
          <Button size="small" color="primary" onClick={() => merge.mutate()} disabled={mergeDisabled}>
            {merge.isPending ? t("workspace.pr.merging") : t(`workspace.pr.${mergeMethod}`)}
          </Button>
          <Divider
            orientation="vertical"
            flexItem
            sx={{ my: 0.75, borderColor: mergeDisabled ? "divider" : "primary.main", opacity: mergeDisabled ? 1 : 0.4 }}
          />
          <Button
            size="small"
            color="primary"
            onClick={(event) => setAnchorEl(event.currentTarget)}
            disabled={mergeDisabled}
            aria-label={t("workspace.pr.mergeMethod")}
            sx={{ minWidth: 0, px: 0.75 }}
          >
            <LuChevronDown size={14} />
          </Button>
        </Box>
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
              role="menuitemradio"
              aria-checked={method === mergeMethod}
              onClick={() => {
                setMergeMethod(method);
                setAnchorEl(null);
              }}
            >
              <MenuCheck checked={method === mergeMethod} />
              {t(labelKey)}
            </MenuItem>
          ))}
          <Divider />
          {/* A merge option, not an action: toggling it keeps the menu open. */}
          <MenuItem role="menuitemcheckbox" aria-checked={deleteBranch} onClick={() => setDeleteBranch(!deleteBranch)}>
            <MenuCheck checked={deleteBranch} />
            {t("workspace.pr.deleteBranch")}
          </MenuItem>
        </Menu>
        <Button size="small" onClick={() => close.mutate()} disabled={close.isPending}>
          {close.isPending ? t("workspace.pr.closing") : t("workspace.pr.close")}
        </Button>
        {trailing ? (
          <>
            <Box sx={{ flex: 1 }} />
            {trailing}
          </>
        ) : null}
      </Stack>
      {error ? (
        <Alert severity="error" onClose={clearErrors}>
          {error.message}
        </Alert>
      ) : null}
    </>
  );
}
