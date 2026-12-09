import { Box, Typography } from "@mui/material";
import { useProject } from "@renderer/domains/workspace";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";

type OverviewProjectLabelProps = {
  /** A project ID. */
  projectId: string;
  name: string;
};

/** A project's icon and name, as the Overview lists show them. */
export function OverviewProjectLabel({ projectId, name }: OverviewProjectLabelProps) {
  const project = useProject(projectId);
  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
      <ProjectIcon icon={project?.icon} color={project?.color} size={14} />
      <Typography component="span" variant="inherit" noWrap>
        {name}
      </Typography>
    </Box>
  );
}
