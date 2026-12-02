import { Alert, Button, ButtonGroup, Checkbox, FormControlLabel, Menu, MenuItem, Stack } from "@mui/material";
import { daemonClient } from "@renderer/transport/daemon";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronDown } from "react-icons/lu";
import { gitProjectionStore } from "../../state/gitProjectionStore";
import type { MergeMethod, PullRequestTabDerivedState } from "./pullRequestTabState";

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
  const [isMerging, setIsMerging] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { prNumber } = state;

  const complete = (status: "closed" | "merged") =>
    gitProjectionStore.getState().setWorkspacePullRequest(workspaceId, {
      ...(pullRequest ?? {
        number: prNumber ?? 0,
        title: state.prTitle ?? "",
        url: state.prUrl ?? "",
        branch: state.prBranch ?? "",
        baseBranch: state.prBaseBranch ?? "",
        complete: true,
      }),
      ...(status === "merged" ? { complete: true } : { githubState: "CLOSED" }),
      status,
    });
  const merge = async () => {
    if (!prNumber || isMerging) return;
    setIsMerging(true);
    setError(null);
    try {
      await daemonClient.call("git.prMerge", { workspaceId, prNumber, method: mergeMethod, deleteBranch });
      complete("merged");
    } catch (cause: unknown) {
      console.error("[PullRequestTabView] merge failed", cause);
      setError(getErrorMessage(cause));
    } finally {
      setIsMerging(false);
    }
  };
  const close = async () => {
    if (!prNumber || isClosing) return;
    setIsClosing(true);
    setError(null);
    try {
      await daemonClient.call("git.prClose", { workspaceId, prNumber });
      complete("closed");
    } catch (cause: unknown) {
      console.error("[PullRequestTabView] close failed", cause);
      setError(getErrorMessage(cause));
    } finally {
      setIsClosing(false);
    }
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
              onClick={() => void merge()}
              disabled={!state.mergeEnabled || isMerging}
              sx={{ fontSize: 13, px: 1.5, py: 0.25, lineHeight: 1.5 }}
            >
              {isMerging ? t("workspace.pr.merging") : t(`workspace.pr.${mergeMethod}`)}
            </Button>
            <Button
              onClick={(event) => setAnchorEl(event.currentTarget)}
              disabled={!state.mergeEnabled || isMerging}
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
            onClick={() => void close()}
            disabled={isClosing}
            sx={{ fontSize: 13, px: 1.5, py: 0.25, lineHeight: 1.5, minWidth: 0 }}
          >
            {isClosing ? t("workspace.pr.closing") : t("workspace.pr.close")}
          </Button>
        </Stack>
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={deleteBranch}
              onChange={(_, checked) => setDeleteBranch(checked)}
              disabled={!state.mergeEnabled || isMerging}
              sx={{ py: 0 }}
            />
          }
          label={t("workspace.pr.deleteBranch")}
          sx={{ mx: 0, "& .MuiFormControlLabel-label": { fontSize: 12 } }}
        />
      </Stack>
      {error ? (
        <Alert severity="error" variant="outlined" onClose={() => setError(null)} sx={{ fontSize: 12 }}>
          {error}
        </Alert>
      ) : null}
    </>
  );
}
