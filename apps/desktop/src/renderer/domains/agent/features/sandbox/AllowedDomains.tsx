import { Box } from "@mui/material";
import { usePreference } from "@renderer/domains/preferences";
import { AddButton } from "@renderer/ui/common/AddButton";
import { SettingsEntryList } from "@renderer/ui/settings/SettingsEntryList";
import { SettingsSectionHeader } from "@renderer/ui/settings/SettingsSectionHeader";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { setSandboxDomains } from "../../mutations/sandboxMutations";
import { sandboxPreference } from "../../queries/sandboxPreference";
import { AddDomainDialog } from "./AddDomainDialog";

/** The domains agents may reach, of one project or of all. */
export function AllowedDomains({ projectId }: { projectId: string | null }) {
  const { t } = useTranslation();
  const [isAdding, setIsAdding] = useState(false);
  const settings = usePreference(sandboxPreference);
  if (!settings) return null;
  const domains = (projectId ? settings.projects[projectId]?.network.domains : settings.network.domains) ?? [];

  return (
    <Box>
      <SettingsSectionHeader
        title={t("settings.networkLimits.domains.title")}
        description={t("settings.networkLimits.domains.description")}
        action={<AddButton label={t("settings.networkLimits.domains.add")} onClick={() => setIsAdding(true)} />}
      />
      <SettingsEntryList
        entries={domains}
        inherited={projectId ? settings.network.domains : []}
        inheritedLabel={t("settings.agentLimits.fromDefault")}
        entryLabel={projectId ? t("settings.agentLimits.thisProject") : undefined}
        emptyText={t("settings.networkLimits.domains.empty")}
        removeLabel={t("settings.networkLimits.domains.remove")}
        onRemove={(domain) =>
          void setSandboxDomains(
            projectId,
            domains.filter((other) => other !== domain),
          )
        }
      />
      {isAdding ? <AddDomainDialog projectId={projectId} onClose={() => setIsAdding(false)} /> : null}
    </Box>
  );
}
