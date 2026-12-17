import { Box } from "@mui/material";
import { getFileIcon } from "./fileIcons";

type Props = {
  path: string;
  isDirectory?: boolean;
  /** An open folder draws its open glyph. */
  isExpanded?: boolean;
  size?: 14 | 16;
};

/** The grey line icon of a file or folder by its name: in trees, tabs, results and attachments. */
export function FileIcon({ path, isDirectory = false, isExpanded = false, size = 14 }: Props) {
  const Icon = getFileIcon(path, isDirectory, isExpanded);
  return (
    <Box
      component="span"
      aria-hidden="true"
      sx={{ display: "inline-flex", flexShrink: 0, color: "text.secondary", "& svg": { display: "block" } }}
    >
      <Icon size={size} />
    </Box>
  );
}
