import { LoginView, sessionStore, useSessionBootstrap } from "@renderer/domains/session";
import { Outlet } from "react-router-dom";
import { OnboardOrgView } from "../onboarding/OnboardOrgView";
import { WorkspaceShell } from "../shell/WorkspaceShell";
import { WorkspaceShortcutScope } from "../shell/shortcuts/ShortcutsProvider";
import { LoadingView } from "./LoadingView";

/** Shows the workspace page, or the screen the session needs first: loading, sign-in or a first organization. */
export function SessionGate() {
  const { authStatusResolved, bootstrapReady, bootstrapError, onRetry } = useSessionBootstrap();
  const isAuthenticated = sessionStore((state) => state.isAuthenticated);
  const organizations = sessionStore((state) => state.organizations);

  if (!authStatusResolved) {
    return <LoadingView hasError={false} onRetry={() => {}} />;
  }

  if (!isAuthenticated) {
    return <LoginView />;
  }

  if (!bootstrapReady) {
    return <LoadingView hasError={Boolean(bootstrapError)} onRetry={onRetry} />;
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
