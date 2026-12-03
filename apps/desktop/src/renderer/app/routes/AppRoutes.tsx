import { SettingsView } from "@renderer/domains/settings";
import { OverlayPage } from "@renderer/ui/common/OverlayPage";
import { HashRouter, Route, Routes } from "react-router-dom";
import { AppFrame } from "../features/shell/AppFrame";
import { NotFoundView, SessionGate } from "./SessionGate";

/**
 * Application route tree — the single owner of route composition (Phase 11,
 * desktop5.md). Route files own route parameters, layout, and page-local
 * display state only; session bootstrap lives in
 * `useSessionBootstrap` (session Domain).
 */
export function AppRoutes() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppFrame />}>
          <Route path="/" element={<SessionGate />}>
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
