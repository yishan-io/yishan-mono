import { Box, MenuItem, Select, Typography } from "@mui/material";
import { QuietChoices } from "@renderer/ui/common/QuietChoices";
import { SelectChevron } from "@renderer/ui/common/SelectChevron";
import { useTranslation } from "react-i18next";
import { useOverviewProjectOptions } from "../../hooks/useOverviewData";
import type { OverviewTimeRange } from "../../overviewTypes";
import { overviewStore } from "../../state/overviewStore";
import { OverviewProjectLabel } from "./OverviewProjectLabel";

const TIME_RANGE_OPTIONS: { value: OverviewTimeRange; label: string }[] = [
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
];

/** The page's filters on one quiet line: the range as text choices, the project as a plain dropdown, the UTC note. */
export function OverviewFiltersView() {
  const { t } = useTranslation();
  const projects = useOverviewProjectOptions();
  const timeRange = overviewStore((state) => state.timeRange);
  const selectedProjectId = overviewStore((state) => state.selectedProjectId);

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
      <QuietChoices
        label={t("overview.filters.timeRange")}
        choices={TIME_RANGE_OPTIONS}
        value={timeRange}
        onChange={(value) => overviewStore.getState().setTimeRange(value)}
      />
      <Select
        variant="standard"
        disableUnderline
        value={selectedProjectId ?? ""}
        onChange={(event) => overviewStore.getState().setSelectedProjectId(event.target.value || undefined)}
        displayEmpty
        IconComponent={SelectChevron}
        inputProps={{ "aria-label": t("overview.filters.project") }}
        sx={{
          fontSize: 12,
          color: "text.secondary",
          "&:hover": { color: "text.primary" },
          "& .MuiSelect-select": { py: 0.5, display: "flex", alignItems: "center" },
          "& .MuiSelect-icon": { color: "inherit" },
        }}
      >
        <MenuItem value="">{t("overview.filters.allProjects")}</MenuItem>
        {projects.map((project) => (
          <MenuItem key={project.id} value={project.id}>
            <OverviewProjectLabel projectId={project.id} name={project.name} />
          </MenuItem>
        ))}
      </Select>
      <Typography variant="caption" sx={{ ml: "auto", color: "text.disabled" }}>
        {t("overview.filters.utcNote")}
      </Typography>
    </Box>
  );
}
