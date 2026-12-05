import { useLoadSession } from "@renderer/domains/session";
import { Outlet } from "react-router-dom";
import { WorkspaceShell } from "./WorkspaceShell";
import { WorkspaceShortcutScope } from "./shortcuts/ShortcutsProvider";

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
