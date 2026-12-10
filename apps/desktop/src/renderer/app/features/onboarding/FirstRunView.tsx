import { usePreference } from "@renderer/domains/preferences";
import { toolSetupPreference } from "@renderer/domains/settings";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { OnboardingView } from "./OnboardingView";
import { ToolSetupView } from "./ToolSetupView";

/** Without projects: the tool setup until it is finished or skipped, then the first-project form. */
export function FirstRunView() {
  const toolSetup = usePreference(toolSetupPreference);

  if (!toolSetup) return <CenteredSpinner />;
  // Dismissing saves the preference, which switches this view to the next step.
  if (!toolSetup.dismissed) return <ToolSetupView onDone={() => undefined} />;
  return <OnboardingView />;
}
