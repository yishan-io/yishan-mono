import {
  Box,
  Button,
  Checkbox,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Popover,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuListFilter } from "react-icons/lu";
import { setVisibleProjectIds } from "../../mutations/projectMutations";
import { projectPrimaryWorkspace } from "../../queries/projectLookups";
import { useProjects, useVisibleProjects } from "../../queries/projectLookups";

/** Returns true when a project matches the quick-search keyword. */
function matchesSearch(name: string, path: string, keyword: string): boolean {
  const normalizedKeyword = keyword.trim().toLowerCase();
  if (!normalizedKeyword) {
    return true;
  }

  return name.toLowerCase().includes(normalizedKeyword) || path.toLowerCase().includes(normalizedKeyword);
}

/** Renders the project filter trigger and popover with select-all control and quick search. */
export function ProjectFilter() {
  const { t } = useTranslation();
  const projects = useProjects();
  const visibleIds = useVisibleProjects().map((project) => project.id);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [search, setSearch] = useState("");

  const handleSelectAll = () => {
    setVisibleProjectIds(projects.map((project) => project.id));
  };

  return (
    <>
      <Tooltip title={t("project.actions.pin")}>
        <IconButton size="xs" aria-label={t("project.actions.pin")} onClick={(event) => setAnchor(event.currentTarget)}>
          <LuListFilter size={13} />
        </IconButton>
      </Tooltip>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => {
          setAnchor(null);
          setSearch("");
        }}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            style: {
              backgroundImage: "none",
            },
            sx: {
              mt: 1,
              overflow: "visible",
              border: (theme) => `1px solid ${theme.palette.divider}`,
              "&::before": {
                content: '""',
                position: "absolute",
                top: 0,
                right: 16,
                width: 10,
                height: 10,
                bgcolor: "background.default",
                backgroundImage: "none",
                transform: "translateY(-50%) rotate(45deg)",
                zIndex: 0,
                boxShadow: (theme) => `-1px -1px 0 0 ${theme.palette.divider}`,
              },
            },
          },
        }}
      >
        <Box sx={{ width: 240, p: 1 }}>
          <Stack
            direction="row"
            sx={{
              alignItems: "center",
              justifyContent: "space-between",
              mb: 1,
            }}
          >
            <Typography variant="caption" color="textSecondary">
              {t("project.pin.sections.projects")}
            </Typography>
            <Button size="small" sx={{ minWidth: 0, px: 0.75, py: 0.25, fontSize: 11 }} onClick={handleSelectAll}>
              {t("project.pin.actions.all")}
            </Button>
          </Stack>
          <TextField
            value={search}
            fullWidth
            autoFocus
            placeholder={t("project.pin.searchPlaceholder")}
            onChange={(event) => setSearch(event.target.value)}
            size="xs"
            slotProps={{
              htmlInput: {
                "aria-label": t("project.pin.searchAriaLabel"),
              },
            }}
          />
          <List dense disablePadding sx={{ mt: 1, maxHeight: 260, overflowY: "auto" }}>
            {projects
              .filter((project) =>
                matchesSearch(project.name, projectPrimaryWorkspace(project)?.localPath ?? "", search),
              )
              .map((project) => {
                const checked = visibleIds.includes(project.id);
                const isLastSelected = checked && visibleIds.length === 1;

                return (
                  <ListItem key={project.id} disablePadding>
                    <ListItemButton
                      disabled={isLastSelected}
                      onClick={() => {
                        if (isLastSelected) {
                          return;
                        }
                        setVisibleProjectIds((currentIds) => {
                          if (currentIds.includes(project.id)) {
                            return currentIds.length === 1 ? currentIds : currentIds.filter((id) => id !== project.id);
                          }
                          return [...currentIds, project.id];
                        });
                      }}
                      sx={{ py: 0, px: 0.5, minHeight: 28 }}
                    >
                      <Checkbox
                        size="small"
                        checked={checked}
                        disabled={isLastSelected}
                        tabIndex={-1}
                        disableRipple
                        sx={{ p: 0.5, mr: 0.5, "& .MuiSvgIcon-root": { fontSize: 18 } }}
                      />
                      <ListItemText primary={project.name} />
                    </ListItemButton>
                  </ListItem>
                );
              })}
          </List>
        </Box>
      </Popover>
    </>
  );
}
