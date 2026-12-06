import { Box, Stack } from "@mui/material";

import { useProgressingLocalTaskCount } from "@renderer/domains/local-task";
import { useTranslation } from "react-i18next";
import { LuChartBar, LuClock3, LuListTodo } from "react-icons/lu";
import { layoutStore } from "../../../state/layoutStore";
import { NavItem } from "./NavItem";
import { toggleTaskHub } from "./taskHub";
import { toggleOverlayPanel } from "./toggleOverlayPanel";

/** Renders the overview, tasks, and scheduled-job entries that toggle overlay panels. */
export function OverlayNav() {
  const { t } = useTranslation();
  const overlayPanel = layoutStore((state) => state.overlayPanel);
  const progressingTaskCount = useProgressingLocalTaskCount();

  return (
    <Stack spacing={0.25} sx={{ px: 1, pt: 1, flexShrink: 0 }}>
      <NavItem
        icon={LuChartBar}
        label={t("overview.title")}
        isSelected={overlayPanel === "overview"}
        onClick={() => toggleOverlayPanel("overview")}
      />
      <NavItem
        icon={LuListTodo}
        label={t("localTask.title")}
        ariaLabel={t("localTask.progressingCount", { count: progressingTaskCount })}
        isSelected={overlayPanel === "tasks"}
        onClick={toggleTaskHub}
        trailing={
          progressingTaskCount > 0 ? (
            <Box
              component="span"
              data-testid="local-task-active-count"
              sx={{
                minWidth: 18,
                px: 0.5,
                borderRadius: 1,
                bgcolor: "action.selected",
                color: "text.secondary",
                typography: "caption",
                lineHeight: "18px",
                textAlign: "center",
              }}
            >
              {progressingTaskCount > 99 ? "99+" : progressingTaskCount}
            </Box>
          ) : null
        }
      />
      <NavItem
        icon={LuClock3}
        label={t("scheduledJob.title")}
        isSelected={overlayPanel === "scheduledJob"}
        onClick={() => toggleOverlayPanel("scheduledJob")}
      />
    </Stack>
  );
}
