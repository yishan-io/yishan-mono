import { LoginView, sessionStore, useLoadSession } from "@renderer/domains/session";
import { Outlet } from "react-router-dom";
import { OnboardOrgView } from "../onboarding/OnboardOrgView";
import { WorkspaceShell } from "../shell/WorkspaceShell";
import { WorkspaceShortcutScope } from "../shell/shortcuts/ShortcutsProvider";
import { LoadingView } from "./LoadingView";

/** Shows the workspace page, or the screen the session needs first: loading, sign-in or a first organization. */
export function SessionGate() {
  const { isLoading, hasError, retry } = useLoadSession();
  const isSignedOut = sessionStore((state) => state.status === "signed-out");
  const organizations = sessionStore((state) => state.organizations);

  if (isSignedOut) {
    return <LoginView />;
  }

  if (isLoading) {
    return <LoadingView hasError={hasError} onRetry={retry} />;
  }

  if (organizations.length === 0) {
    return <OnboardOrgView />;
  }

  return (
    <>
      <WorkspaceShortcutScope>
        <WorkspaceShell />
      </WorkspaceShortcutScope>
      <Outlet />
    </>
  );
}
