import { SettingsView } from "@renderer/domains/settings";
import { OverlayPage } from "@renderer/ui/common/OverlayPage";
import { HashRouter, Route, Routes } from "react-router-dom";
import { ToolSetupRoute } from "./features/onboarding/ToolSetupRoute";
import { AppFrame } from "./features/shell/AppFrame";
import { NotFoundView } from "./features/shell/NotFoundView";
import { WorkspaceRoute } from "./features/shell/WorkspaceRoute";

/** The app's routes. Settings and the tool setup cover the workspace page, which stays mounted below them. */
export function AppRoutes() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppFrame />}>
          <Route path="/" element={<WorkspaceRoute />}>
            <Route index element={null} />
            <Route
              path="settings"
              element={
                <OverlayPage>
                  <SettingsView />
                </OverlayPage>
              }
            />
            <Route
              path="setup"
              element={
                <OverlayPage>
                  <ToolSetupRoute />
                </OverlayPage>
              }
            />
          </Route>
          <Route path="*" element={<NotFoundView />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
