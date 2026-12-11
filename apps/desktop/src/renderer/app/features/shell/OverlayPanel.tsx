import { AutomationView } from "@renderer/domains/automation";
import { TaskHubView } from "@renderer/domains/local-task";
import { OverviewView } from "@renderer/domains/overview";
import { OverlayPage } from "@renderer/ui/common/OverlayPage";
import { layoutStore } from "../../state/layoutStore";

const closeOverlay = () => layoutStore.getState().setOverlayPanel(null);

/** The page open over the main pane, if any. */
export function OverlayPanel() {
  const panel = layoutStore((state) => state.overlayPanel);
  if (!panel) return null;

  return (
    <OverlayPage>
      {panel === "automations" ? <AutomationView /> : null}
      {panel === "overview" ? <OverviewView onClose={closeOverlay} /> : null}
      {panel === "tasks" ? <TaskHubView /> : null}
    </OverlayPage>
  );
}
