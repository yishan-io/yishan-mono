import { Box, IconButton, InputAdornment, TextField, Tooltip } from "@mui/material";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuListFilter, LuRefreshCw, LuSearch } from "react-icons/lu";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import type { LocalTaskFilters } from "../../localTaskTypes";
import { localTaskStore } from "../../state/localTaskStore";
import { LocalTaskHubFilterChips } from "./LocalTaskHubFilterChips";
import { LocalTaskHubFilterMenu } from "./LocalTaskHubFilterMenu";

type Props = {
  filters: LocalTaskFilters;
  projects: Array<{ id: string; name: string; icon?: string }>;
  onRefresh: () => void;
};

/** Search box, filter menu, refresh button and active filter chips above the Task Hub list. */
export function TaskHubSearchToolbar({ filters, projects, onRefresh }: Props) {
  const { t } = useTranslation();
  const searchQuery = localTaskStore((state) => state.hubSearchQuery);
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
  const [filterMenuAnchor, setFilterMenuAnchor] = useState<HTMLElement | null>(null);
  const handleSearchChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    localTaskStore.getState().setHubSearchQuery(event.target.value);
  }, []);
  const handleCloseFilterMenu = useCallback(() => setFilterMenuAnchor(null), []);

  return (
    <Box sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
        <TextField
          size="small"
          placeholder={t("localTask.search.label")}
          value={searchQuery}
          onChange={handleSearchChange}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <LuSearch size={16} />
                </InputAdornment>
              ),
            },
            htmlInput: { "aria-label": t("localTask.search.label") },
          }}
          sx={{
            minWidth: 0,
            flex: 1,
            "& .MuiInputBase-root": { minHeight: 32 },
            "& .MuiInputBase-input": { py: 0.5, fontSize: "0.8125rem" },
          }}
        />
        <Tooltip title={t("localTask.actions.filter")}>
          <IconButton
            size="small"
            color={filterMenuAnchor ? "primary" : "default"}
            aria-label={t("localTask.actions.filter")}
            aria-expanded={Boolean(filterMenuAnchor)}
            aria-controls="local-task-hub-filter-menu"
            onClick={(event) => setFilterMenuAnchor(event.currentTarget)}
          >
            <LuListFilter size={17} />
          </IconButton>
        </Tooltip>
        <Tooltip title={t("localTask.actions.refresh")}>
          <IconButton size="small" aria-label={t("localTask.actions.refresh")} onClick={onRefresh}>
            <LuRefreshCw size={17} />
          </IconButton>
        </Tooltip>
      </Box>
      <LocalTaskHubFilterChips filters={filters} projects={projects} tagCatalog={tagCatalog} />
      <LocalTaskHubFilterMenu
        anchorEl={filterMenuAnchor}
        filters={filters}
        projects={projects}
        tagCatalog={tagCatalog}
        onClose={handleCloseFilterMenu}
      />
    </Box>
  );
}
