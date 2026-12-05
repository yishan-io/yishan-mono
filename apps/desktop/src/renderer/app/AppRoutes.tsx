import { SettingsView } from "@renderer/domains/settings";
import { OverlayPage } from "@renderer/ui/common/OverlayPage";
import { HashRouter, Route, Routes } from "react-router-dom";
import { AppFrame } from "./features/shell/AppFrame";
import { NotFoundView } from "./features/shell/NotFoundView";
import { WorkspaceRoute } from "./features/shell/WorkspaceRoute";

/** The app's routes. Settings covers the workspace page, which stays mounted below it. */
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
          </Route>
          <Route path="*" element={<NotFoundView />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
