import { Box, IconButton, InputBase, Tooltip, Typography } from "@mui/material";
import { GitChangeTotals } from "@renderer/ui/git/GitChangeTotals";
import type { GitChangeFile } from "@yishan-io/core/git";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuEye, LuList, LuListTree, LuSearch, LuX } from "react-icons/lu";
import type { ChangesView } from "./changeRows";

type Props = {
  files: GitChangeFile[];
  view: ChangesView;
  filter: string;
  onViewChange: (view: ChangesView) => void;
  onFilterChange: (filter: string) => void;
  onViewAllDiffs: () => void;
};

const iconSx = { color: "text.secondary", p: 0.5 } as const;

/** One faint line under the scopes: how much changed, then filter, list or tree, and all diffs as small icons. */
export function ChangesToolbar({ files, view, filter, onViewChange, onFilterChange, onViewAllDiffs }: Props) {
  const { t } = useTranslation();
  const [filtering, setFiltering] = useState(filter.length > 0);
  const additions = files.reduce((sum, file) => sum + file.additions, 0);
  const deletions = files.reduce((sum, file) => sum + file.deletions, 0);
  const closeFilter = () => {
    setFiltering(false);
    onFilterChange("");
  };
  const nextView = view === "list" ? "tree" : "list";
  const viewLabel = t(nextView === "tree" ? "files.git.showTree" : "files.git.showList");

  return (
    <Box
      sx={{ display: "flex", alignItems: "center", gap: 0.25, px: 1.75, pr: 1, minHeight: 30, color: "text.secondary" }}
    >
      {filtering ? (
        <InputBase
          autoFocus
          value={filter}
          placeholder={t("files.git.filterFiles")}
          inputProps={{ "aria-label": t("files.git.filterFiles") }}
          onChange={(event) => onFilterChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") closeFilter();
          }}
          sx={{ flex: 1, minWidth: 0, fontSize: 12 }}
        />
      ) : (
        <Box sx={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 0.75 }}>
          <Typography noWrap sx={{ fontSize: 12 }}>
            {t("files.git.fileCount", { count: files.length })}
          </Typography>
          <GitChangeTotals additions={additions} deletions={deletions} hideZeroSides sx={{ fontSize: 12 }} />
        </Box>
      )}
      <Tooltip title={t("files.git.filterFiles")}>
        <IconButton
          size="small"
          aria-label={t("files.git.filterFiles")}
          aria-pressed={filtering}
          onClick={() => (filtering ? closeFilter() : setFiltering(true))}
          sx={iconSx}
        >
          {filtering ? <LuX size={14} /> : <LuSearch size={14} />}
        </IconButton>
      </Tooltip>
      <Tooltip title={viewLabel}>
        <IconButton size="small" aria-label={viewLabel} onClick={() => onViewChange(nextView)} sx={iconSx}>
          {nextView === "tree" ? <LuListTree size={14} /> : <LuList size={14} />}
        </IconButton>
      </Tooltip>
      {files.length > 0 ? (
        <Tooltip title={t("files.git.viewAllDiffs")}>
          <IconButton size="small" aria-label={t("files.git.viewAllDiffs")} onClick={onViewAllDiffs} sx={iconSx}>
            <LuEye size={14} />
          </IconButton>
        </Tooltip>
      ) : null}
    </Box>
  );
}
