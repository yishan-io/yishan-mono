import { Box } from "@mui/material";
import type { IconType } from "react-icons";
import { LuBox } from "react-icons/lu";

/** A workspace: an outlined cube. */
export const WorkspaceIcon: IconType = LuBox;

/** The project's primary workspace: the same cube with its outline tinted, so it stands out without a heavier line. */
export const PrimaryWorkspaceIcon: IconType = (props) => (
  <Box
    component="span"
    sx={{ display: "inline-flex", "& svg path:first-of-type": { fill: "currentColor", fillOpacity: 0.25 } }}
  >
    <LuBox {...props} />
  </Box>
);
