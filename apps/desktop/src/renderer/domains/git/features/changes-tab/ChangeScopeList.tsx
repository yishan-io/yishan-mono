import { Box, ButtonBase, Typography } from "@mui/material";
import type { GitCommitComparison } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/** What the changes list shows: the working tree, the whole branch, or one commit by hash. */
export type ChangeScope = "uncommitted" | "all" | string;

/** Commits listed before the rest fold into one "earlier commits" row. */
const RECENT_COMMITS = 3;
// About nine rows; past that the scope list scrolls so the files below stay in view.
const SCOPE_MAX_HEIGHT_PX = 240;

type Props = {
  comparison: GitCommitComparison;
  targetBranch: string;
  uncommittedCount: number;
  selected: ChangeScope;
  onSelect: (scope: ChangeScope) => void;
};

/** ◇ the whole branch, ● the working tree, ○ one commit; none keeps the label aligned. */
type ScopeMarkKind = "all" | "uncommitted" | "commit" | "none";

const MARK_SIZE_PX = 7;

function ScopeMark({ kind }: { kind: ScopeMarkKind }) {
  const shape =
    kind === "all"
      ? { border: "1.25px solid currentColor", transform: "rotate(45deg) scale(0.9)" }
      : kind === "uncommitted"
        ? { borderRadius: "50%", bgcolor: "currentColor" }
        : kind === "commit"
          ? { borderRadius: "50%", border: "1.25px solid currentColor" }
          : {};
  return (
    <Box aria-hidden sx={{ width: 10, flexShrink: 0, display: "flex", justifyContent: "center" }}>
      <Box sx={{ width: MARK_SIZE_PX, height: MARK_SIZE_PX, boxSizing: "border-box", ...shape }} />
    </Box>
  );
}

type ScopeRowProps = {
  label: string;
  mark: ScopeMarkKind;
  count?: number;
  title?: string;
  selected?: boolean;
  onClick: () => void;
};

function ScopeRow({ label, mark, count, title, selected = false, onClick }: ScopeRowProps) {
  return (
    <ButtonBase
      aria-pressed={selected}
      title={title}
      onClick={onClick}
      sx={{
        width: "100%",
        minHeight: 26,
        px: 0.75,
        gap: 1,
        borderRadius: 1,
        justifyContent: "flex-start",
        color: selected ? "text.primary" : "text.secondary",
        bgcolor: selected ? "action.selected" : "transparent",
        "&:hover": { bgcolor: selected ? "action.selected" : "action.hover" },
      }}
    >
      <ScopeMark kind={mark} />
      <Typography
        noWrap
        sx={{ flex: 1, minWidth: 0, fontSize: 12, textAlign: "left", fontWeight: selected ? 500 : 400 }}
      >
        {label}
      </Typography>
      {count === undefined ? null : (
        <Typography sx={{ fontSize: 12, color: "text.disabled", flexShrink: 0 }}>{count}</Typography>
      )}
    </ButtonBase>
  );
}

function countPaths(files: { path: string }[]) {
  return new Set(files.map((file) => file.path.trim().replace(/\\/g, "/")).filter(Boolean)).size;
}

/** The branch being compared, then each scope of its changes as one row; older commits stay folded. */
export function ChangeScopeList({ comparison, targetBranch, uncommittedCount, selected, onSelect }: Props) {
  const { t } = useTranslation();
  const { commits } = comparison;
  const selectedIndex = commits.findIndex((commit) => commit.hash === selected);
  const [showEarlier, setShowEarlier] = useState(false);
  // One leftover commit takes a row either way, so it is listed rather than folded; a selected earlier commit stays
  // in view.
  const canFold = commits.length > RECENT_COMMITS + 1 && selectedIndex < RECENT_COMMITS;
  const folds = canFold && !showEarlier;
  const shownCommits = folds ? commits.slice(0, RECENT_COMMITS) : commits;
  const branchLine = [comparison.currentBranch, targetBranch.trim()].filter(Boolean).join(" → ");

  return (
    // Shrinks and scrolls when every commit is listed, so the files below keep their room.
    <Box sx={{ px: 1, pt: 0.5, minWidth: 0, flex: "0 1 auto", minHeight: 0, display: "flex", flexDirection: "column" }}>
      {branchLine ? (
        <Typography
          noWrap
          title={branchLine}
          data-testid="change-scope-branches"
          sx={{ px: 0.75, pb: 0.5, fontSize: 12, color: "text.secondary" }}
        >
          {branchLine}
        </Typography>
      ) : null}
      <Box
        role="group"
        aria-label={t("files.git.changeScope")}
        sx={{ minHeight: 0, maxHeight: SCOPE_MAX_HEIGHT_PX, overflowY: "auto" }}
      >
        <ScopeRow
          label={t("files.git.allChanges")}
          mark="all"
          count={countPaths(comparison.allChangedFiles)}
          selected={selected === "all"}
          onClick={() => onSelect("all")}
        />
        <ScopeRow
          label={t("files.git.uncommitted")}
          mark="uncommitted"
          count={uncommittedCount}
          selected={selected === "uncommitted"}
          onClick={() => onSelect("uncommitted")}
        />
        {shownCommits.map((commit) => (
          <ScopeRow
            key={commit.hash}
            label={commit.subject}
            mark="commit"
            title={`${commit.shortHash} ${commit.subject}`}
            count={countPaths(commit.changedFiles)}
            selected={selected === commit.hash}
            onClick={() => onSelect(commit.hash)}
          />
        ))}
        {folds ? (
          <ScopeRow
            label={t("files.git.earlierCommits", { count: commits.length - RECENT_COMMITS })}
            mark="none"
            onClick={() => setShowEarlier(true)}
          />
        ) : null}
        {canFold && showEarlier ? (
          <ScopeRow label={t("files.git.fewerCommits")} mark="none" onClick={() => setShowEarlier(false)} />
        ) : null}
      </Box>
    </Box>
  );
}
