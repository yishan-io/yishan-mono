import { Box, IconButton, InputBase, Tooltip } from "@mui/material";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import type { LocalTaskListParams } from "@yishan-io/core/daemon/generated";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuListFilter, LuSearch } from "react-icons/lu";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { localTaskStore } from "../../state/localTaskStore";
import { FilterMenu } from "./FilterMenu";

type Props = {
  filters: LocalTaskListParams;
  projects: Array<{ id: string; name: string; icon?: string }>;
};

/**
 * The Task Hub's search and filter, in the page header: a borderless search field and the filter menu button.
 * The list follows the daemon's task events, so it needs no refresh button.
 */
export function SearchToolbar({ filters, projects }: Props) {
  const { t } = useTranslation();
  const searchQuery = localTaskStore((state) => state.hubSearchQuery);
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
  const [filterMenuAnchor, setFilterMenuAnchor] = useState<HTMLElement | null>(null);
  const handleCloseFilterMenu = useCallback(() => setFilterMenuAnchor(null), []);

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: ICON_BUTTON_GAP }}>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          height: 28,
          px: 1,
          width: 220,
          borderRadius: 1,
          color: "text.secondary",
          bgcolor: "action.hover",
        }}
      >
        <LuSearch size={14} />
        <InputBase
          value={searchQuery}
          placeholder={t("localTask.search.label")}
          onChange={(event) => localTaskStore.getState().setHubSearchQuery(event.target.value)}
          inputProps={{ "aria-label": t("localTask.search.label") }}
          sx={{ flex: 1, minWidth: 0, fontSize: 13, color: "text.primary" }}
        />
      </Box>
      <Tooltip title={t("localTask.actions.filter")}>
        <IconButton
          size="small"
          color={filterMenuAnchor ? "primary" : "default"}
          aria-label={t("localTask.actions.filter")}
          aria-expanded={Boolean(filterMenuAnchor)}
          aria-controls="local-task-hub-filter-menu"
          onClick={(event) => setFilterMenuAnchor(event.currentTarget)}
        >
          <LuListFilter size={16} />
        </IconButton>
      </Tooltip>
      <FilterMenu
        anchorEl={filterMenuAnchor}
        filters={filters}
        projects={projects}
        tagCatalog={tagCatalog}
        onClose={handleCloseFilterMenu}
      />
    </Box>
  );
}
