import { Stack } from "@mui/material";
import { useState } from "react";
import { AllowedFolders } from "./AllowedFolders";
import { LimitsHeader } from "./LimitsHeader";
import { SandboxWriteList } from "./SandboxWriteList";

/** The Write limits page: where agents may write, for all projects or one, and what they wrote elsewhere. */
export function SandboxSettingsView() {
  const [projectId, setProjectId] = useState<string | null>(null);
  return (
    <Stack spacing={2} data-testid="sandbox-settings-panel">
      <LimitsHeader part="write" projectId={projectId} onProjectChange={setProjectId} />
      <AllowedFolders projectId={projectId} />
      <SandboxWriteList projectId={projectId} />
    </Stack>
  );
}
