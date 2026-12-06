import { Box, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { FormField } from "@renderer/ui/common/FormField";
import { ProjectIcon } from "@renderer/ui/project/ProjectIcon";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";

type Props = {
  projects: ProjectWithWorkspaces[];
  projectId: string;
  onChange: (projectId: string) => void;
};

/** Selects the project that gets the new workspace. */
export function ProjectSelect({ projects, projectId, onChange }: Props) {
  const { t } = useTranslation();

  return (
    <Box sx={{ flex: 1 }}>
      <FormField label={t("workspace.create.project")}>
        {({ labelId }) => (
          <TextField
            select
            fullWidth
            value={projectId}
            onChange={(event) => onChange(event.target.value)}
            slotProps={{
              select: {
                labelId,
                displayEmpty: true,
                autoWidth: false,
                MenuProps: {
                  slotProps: {
                    paper: {
                      sx: {
                        width: "250px !important",
                        minWidth: "250px !important",
                        maxWidth: "250px !important",
                      },
                    },
                    list: {
                      sx: {
                        width: "250px",
                      },
                    },
                  },
                },
                renderValue: (value) => {
                  const selectedValue = typeof value === "string" ? value : "";
                  const selectedProject = projects.find((project) => project.id === selectedValue);

                  return (
                    <Stack sx={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 1 }}>
                      <ProjectIcon icon={selectedProject?.icon} color={selectedProject?.color} size={20} />
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {selectedProject?.name ?? t("project.unknown")}
                      </Typography>
                    </Stack>
                  );
                },
              },
            }}
          >
            {projects.map((project) => {
              return (
                <MenuItem key={project.id} value={project.id}>
                  <Stack sx={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 1 }}>
                    <ProjectIcon icon={project.icon} color={project.color} size={20} />
                    <Typography variant="body2">{project.name}</Typography>
                  </Stack>
                </MenuItem>
              );
            })}
          </TextField>
        )}
      </FormField>
    </Box>
  );
}
