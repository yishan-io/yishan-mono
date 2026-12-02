import { Box } from "@mui/material";
import { getFileIcon } from "./fileIcons";

/** The icon of a file by its name, sized for a tab. */
export function FileIcon({ path }: { path: string }) {
  return <Box component="img" src={getFileIcon(path, false)} alt="" sx={{ width: 14, height: 14, flexShrink: 0 }} />;
}
