import { Box, Button, IconButton, Typography } from "@mui/material";
import { renderProjectIcon } from "@renderer/ui/project/projectIcons";
import { TaskPriorityIcon } from "@renderer/ui/task/TaskPriorityIcon";
import type { LocalTaskListParams, Tag } from "@yishan-io/core/daemon/generated";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { LuBox, LuCircleDot, LuTag, LuX } from "react-icons/lu";
import { useSetLocalTaskHubFilters } from "../../hooks/useLocalTaskMutation";

type ProjectFilterOption = { id: string; name: string; icon?: string };
type FilterChip = {
  field: keyof LocalTaskListParams;
  fieldLabel: string;
  valueLabel: string;
  tagColors?: Array<string | null>;
};

type Props = {
  filters: LocalTaskListParams;
  projects: ProjectFilterOption[];
  tagCatalog: Tag[];
};

/** Renders compact active Task Hub filters and their removal controls. */
export function FilterChips({ filters, projects, tagCatalog }: Props) {
  const setLocalTaskHubFilters = useSetLocalTaskHubFilters();
  const { t } = useTranslation();
  const filterChips = useMemo(() => {
    const chips: FilterChip[] = [];
    if (filters.projectId) {
      chips.push({
        field: "projectId",
        fieldLabel: t("localTask.fields.project"),
        valueLabel: projects.find((project) => project.id === filters.projectId)?.name ?? filters.projectId,
      });
    }
    if (filters.status?.length)
      chips.push({
        field: "status",
        fieldLabel: t("localTask.fields.status"),
        valueLabel: filters.status.map((status) => t(`localTask.status.${status}`)).join(", "),
      });
    if (filters.priority)
      chips.push({
        field: "priority",
        fieldLabel: t("localTask.fields.priority"),
        valueLabel: t(`localTask.priority.${filters.priority}`),
      });
    if (filters.tagIds?.length) {
      const tags = filters.tagIds.map((tagId) => tagCatalog.find((tag) => tag.id === tagId));
      const tagNames = tags.map((tag, index) => tag?.name ?? filters.tagIds?.[index] ?? "");
      chips.push({
        field: "tagIds",
        fieldLabel: t("localTask.fields.tags"),
        valueLabel: tagNames.join(", "),
        tagColors: tags.map((tag) => tag?.color ?? null),
      });
    }
    return chips;
  }, [filters, projects, t, tagCatalog]);
  const handleRemove = useCallback(
    (field: keyof LocalTaskListParams) => {
      void setLocalTaskHubFilters((current) => {
        const nextFilters = { ...current };
        delete nextFilters[field];
        return nextFilters;
      });
    },
    [setLocalTaskHubFilters],
  );
  const handleClearAll = useCallback(() => void setLocalTaskHubFilters({}), [setLocalTaskHubFilters]);

  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.5 }}>
      {filterChips.map((chip) => {
        const filterLabel = `${chip.fieldLabel} ${chip.valueLabel}`;
        const project = chip.field === "projectId" ? projects.find((item) => item.id === filters.projectId) : undefined;
        return (
          <Box
            key={chip.field}
            aria-label={filterLabel}
            sx={{
              display: "inline-flex",
              alignItems: "center",
              minWidth: 0,
              height: 26,
              border: 1,
              borderColor: "divider",
              borderRadius: 1,
              overflow: "hidden",
              fontSize: "0.75rem",
            }}
          >
            <Box
              component="span"
              sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, px: 1, whiteSpace: "nowrap" }}
            >
              {chip.field === "projectId" ? (
                <LuBox aria-hidden="true" size={14} />
              ) : chip.field === "status" ? (
                <LuCircleDot aria-hidden="true" size={14} />
              ) : chip.field === "priority" && filters.priority ? (
                <TaskPriorityIcon priority={filters.priority} size={14} />
              ) : (
                <LuTag aria-hidden="true" size={14} />
              )}
              <Typography component="span" variant="caption">
                {chip.fieldLabel}
              </Typography>
            </Box>
            <Typography component="span" variant="caption" sx={{ borderLeft: 1, borderColor: "divider", px: 1 }}>
              {t("localTask.filters.is")}
            </Typography>
            <Box
              component="span"
              sx={{
                display: "inline-flex",
                alignItems: "center",
                borderLeft: 1,
                borderColor: "divider",
                px: 1,
              }}
            >
              {project ? (
                <Box component="span" sx={{ display: "inline-flex", mr: 0.75 }}>
                  {renderProjectIcon(project.icon ?? undefined, 14)}
                </Box>
              ) : chip.field === "priority" && filters.priority ? (
                <Box component="span" sx={{ display: "inline-flex", mr: 0.75 }}>
                  <TaskPriorityIcon priority={filters.priority} size={14} />
                </Box>
              ) : null}
              {chip.tagColors ? (
                <Box component="span" sx={{ display: "inline-flex", gap: 0.25, mr: 0.75 }}>
                  {chip.tagColors.map((color, index) => (
                    <Box
                      component="span"
                      aria-hidden="true"
                      // biome-ignore lint/suspicious/noArrayIndexKey: tags can share a color, and the dots never reorder
                      key={`${color ?? "default"}-${index}`}
                      sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: color ?? "text.disabled" }}
                    />
                  ))}
                </Box>
              ) : null}
              <Typography component="span" variant="caption" noWrap>
                {chip.valueLabel}
              </Typography>
            </Box>
            <IconButton
              size="small"
              aria-label={t("localTask.filters.remove", { field: chip.fieldLabel })}
              onClick={() => handleRemove(chip.field)}
              sx={{ borderLeft: 1, borderColor: "divider", borderRadius: 0, height: "100%", px: 0.75 }}
            >
              <LuX size={14} />
            </IconButton>
          </Box>
        );
      })}
      {filterChips.length > 0 ? (
        <Button size="small" onClick={handleClearAll} sx={{ minWidth: 0, px: 0.75 }}>
          {t("localTask.filters.clearAll")}
        </Button>
      ) : null}
    </Box>
  );
}
