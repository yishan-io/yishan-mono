import { Box, Tooltip, Typography } from "@mui/material";
import { LuFolderGit2, LuGitBranch } from "react-icons/lu";
import { type OptionRow, ROW_HEIGHT } from "./branchDropdownRows";

type BranchDropdownOptionProps = {
  row: OptionRow;
  selected: boolean;
  onSelect: (value: string) => void;
};

/**
 * Renders one selectable branch or worktree row of the branch dropdown list.
 */
export function BranchDropdownOption({ row, selected, onSelect }: BranchDropdownOptionProps) {
  return (
    <Box
      component="li"
      role="menuitem"
      aria-selected={selected}
      onClick={() => {
        if (row.value) {
          onSelect(row.value);
        }
      }}
      sx={{
        pl: row.indent,
        pr: 1,
        maxWidth: "100%",
        overflow: "hidden",
        minHeight: `${ROW_HEIGHT}px`,
        display: "flex",
        alignItems: "center",
        cursor: row.value ? "pointer" : "default",
        opacity: row.value ? 1 : 0.5,
        bgcolor: selected ? "action.selected" : "transparent",
        "&:hover": row.value ? { bgcolor: "action.hover" } : {},
      }}
    >
      <Tooltip title={row.label} placement="top" enterDelay={500} enterTouchDelay={500}>
        <Box
          component="span"
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 0.75,
            minWidth: 0,
            width: "100%",
            maxWidth: "100%",
          }}
        >
          <Box component="span" sx={{ display: "inline-flex", flexShrink: 0 }}>
            {row.kind === "worktree" ? <LuFolderGit2 size={14} /> : <LuGitBranch size={14} />}
          </Box>
          <Typography
            variant="body2"
            noWrap
            sx={{
              display: "block",
              flex: 1,
              minWidth: 0,
              maxWidth: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {row.label}
          </Typography>
        </Box>
      </Tooltip>
    </Box>
  );
}
