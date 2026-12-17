import { Box, ButtonBase } from "@mui/material";
import type { Task } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { LuChevronRight } from "react-icons/lu";
import { DONE_PAGE_SIZE, type TaskListItem } from "./groupTasks";

/** The height of a status heading or a "more" row in the task list. */
export const GROUP_ROW_HEIGHT = 36;

type Props = {
  item: Exclude<TaskListItem, { kind: "task" }>;
  rowRef: (element: Element | null) => void;
  index: number;
  start: number;
  onToggle: (status: Task["status"]) => void;
  onShowMore: () => void;
  onShowFewer: () => void;
};

const linkSx = {
  fontSize: 12,
  color: "text.secondary",
  px: 0.5,
  borderRadius: 0.5,
  "&:hover": { color: "text.primary" },
} as const;

/**
 * A row of the grouped task list that is not a task: a status heading in small grey capitals that folds its group
 * (as the PR pane's History), or the foot of a long group, offering more of it or folding back to its first page.
 */
export function TaskGroupRow({ item, rowRef, index, start, onToggle, onShowMore, onShowFewer }: Props) {
  const { t } = useTranslation();

  return (
    <Box
      component="tr"
      ref={rowRef}
      data-index={index}
      style={{ transform: `translateY(${start}px)` }}
      sx={{ position: "absolute", top: 0, left: 0, width: "100%", display: "flex" }}
    >
      {item.kind === "group" ? (
        <Box component="td" sx={{ p: 0, height: GROUP_ROW_HEIGHT, display: "flex", alignItems: "flex-end" }}>
          <ButtonBase
            aria-expanded={item.open}
            onClick={() => onToggle(item.status)}
            sx={{
              typography: "overline",
              fontWeight: 600,
              color: "text.secondary",
              gap: 0.5,
              px: 0.5,
              mb: 0.25,
              borderRadius: 0.5,
              "&:hover": { color: "text.primary" },
            }}
          >
            {t(`localTask.status.${item.status}`)} · {item.count}
            <Box
              component="span"
              sx={{ display: "flex", transform: item.open ? "rotate(90deg)" : "none", transition: "transform 120ms" }}
            >
              <LuChevronRight size={12} />
            </Box>
          </ButtonBase>
        </Box>
      ) : (
        <Box
          component="td"
          sx={{ p: 0, pl: 1, height: GROUP_ROW_HEIGHT, display: "flex", alignItems: "center", gap: 1.5 }}
        >
          {item.remaining > 0 ? (
            <ButtonBase onClick={onShowMore} sx={linkSx}>
              {t("localTask.groups.showMore", {
                count: Math.min(item.remaining, DONE_PAGE_SIZE),
                remaining: item.remaining,
              })}
            </ButtonBase>
          ) : null}
          {item.canFold ? (
            <ButtonBase onClick={onShowFewer} sx={linkSx}>
              {t("localTask.groups.showFewer")}
            </ButtonBase>
          ) : null}
        </Box>
      )}
    </Box>
  );
}
