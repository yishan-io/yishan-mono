import { Box, Typography } from "@mui/material";
import { useProjectOrFolder } from "@renderer/domains/workspace";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";

type OverviewProjectLabelProps = {
  /** A project ID, or a local folder's workspace ID. */
  projectId: string;
  name: string;
};

/** A project's or local folder's icon and name, as the Overview lists show them. */
export function OverviewProjectLabel({ projectId, name }: OverviewProjectLabelProps) {
  const entry = useProjectOrFolder(projectId);
  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
      <ProjectIcon icon={entry?.icon} color={entry?.color} size={14} />
      <Typography component="span" variant="inherit" noWrap>
        {name}
      </Typography>
    </Box>
  );
}
