import { Stack } from "@mui/material";
import { useState } from "react";
import { AllowedDomains } from "./AllowedDomains";
import { LimitsHeader } from "./LimitsHeader";
import { SandboxDomainList } from "./SandboxDomainList";

/** The Network limits page: which domains agents may reach, for all projects or one, and which they reached. */
export function NetworkLimitsSettingsView() {
  const [projectId, setProjectId] = useState<string | null>(null);
  return (
    <Stack spacing={2} data-testid="network-limits-settings-panel">
      <LimitsHeader part="network" projectId={projectId} onProjectChange={setProjectId} />
      <AllowedDomains projectId={projectId} />
      <SandboxDomainList projectId={projectId} />
    </Stack>
  );
}
