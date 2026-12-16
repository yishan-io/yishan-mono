import { useLoadSession } from "@renderer/domains/session";
import { Outlet } from "react-router-dom";
import { WorkspaceShortcutScope } from "./shortcuts/ShortcutsProvider";
import { WorkspaceShell } from "./WorkspaceShell";

/** Shows the workspace page at once; the optional cloud account loads beside it. */
export function WorkspaceRoute() {
  useLoadSession();

  return (
    <>
      <WorkspaceShortcutScope>
        <WorkspaceShell />
      </WorkspaceShortcutScope>
      <Outlet />
    </>
  );
}
