import { Stack } from "@mui/material";
import { SettingsCard } from "@renderer/ui/settings/SettingsCard";
import { SettingsRows } from "@renderer/ui/settings/SettingsRows";
import { type SandboxSettings, networkModeOf, writeModeOf } from "../../queries/sandboxPreference";
import { AllowedDomains } from "./AllowedDomains";
import { AllowedFolders } from "./AllowedFolders";
import { LimitsModeRow, LimitsNote } from "./LimitsModeRow";

type Props = {
  projectId: string;
  settings: SandboxSettings;
  supported: boolean;
};

/** One project's limits: each mode and entry its own or the default's. Changes are saved at once. */
export function ProjectLimitsDetail({ projectId, settings, supported }: Props) {
  const writeMode = writeModeOf(settings, projectId);
  const networkMode = networkModeOf(settings, projectId);
  return (
    <Stack spacing={2} data-testid="agent-limits-project">
      <Stack spacing={1}>
        <SettingsCard>
          <SettingsRows>
            <LimitsModeRow part="write" settings={settings} projectId={projectId} disabled={!supported} />
            <LimitsModeRow part="network" settings={settings} projectId={projectId} disabled={!supported} />
          </SettingsRows>
        </SettingsCard>
        <LimitsNote part="write" mode={writeMode} />
        <LimitsNote part="network" mode={networkMode} />
      </Stack>
      <AllowedFolders projectId={projectId} />
      <AllowedDomains projectId={projectId} />
    </Stack>
  );
}
