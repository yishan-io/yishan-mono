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

/** The page's filters, in its header: the UTC note, the project as a plain dropdown, then the range as text choices. */
export function OverviewFiltersView() {
  const { t } = useTranslation();
  const projects = useOverviewProjectOptions();
  const timeRange = overviewStore((state) => state.timeRange);
  const selectedProjectId = overviewStore((state) => state.selectedProjectId);

  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
      <Typography variant="caption" sx={{ color: "text.disabled", whiteSpace: "nowrap" }}>
        {t("overview.filters.utcNote")}
      </Typography>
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
          // Doubled class: beats MUI's own right padding, so the text stops short of the arrow.
          "& .MuiSelect-select.MuiSelect-select": { py: 0.5, pr: 2.75, display: "flex", alignItems: "center" },
          "& .MuiSelect-icon": { color: "inherit", right: 0, top: "calc(50% - 8px)" },
        }}
      >
        <MenuItem value="">{t("overview.filters.allProjects")}</MenuItem>
        {projects.map((project) => (
          <MenuItem key={project.id} value={project.id}>
            <OverviewProjectLabel projectId={project.id} name={project.name} />
          </MenuItem>
        ))}
      </Select>
      <QuietChoices
        label={t("overview.filters.timeRange")}
        choices={TIME_RANGE_OPTIONS}
        value={timeRange}
        onChange={(value) => overviewStore.getState().setTimeRange(value)}
      />
    </Box>
  );
}
