import { Box } from "@mui/material";
import { getFileTreeIcon } from "./fileTreeIcons";

/** The icon of a file by its name, sized for a tab. */
export function FileTabIcon({ path }: { path: string }) {
  return (
    <Box component="img" src={getFileTreeIcon(path, false)} alt="" sx={{ width: 14, height: 14, flexShrink: 0 }} />
  );
}
