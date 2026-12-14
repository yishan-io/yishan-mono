import { Button, Stack } from "@mui/material";
import { usePreference } from "@renderer/domains/preferences";
import { useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { StatusBadge } from "@renderer/ui/common/StatusBadge";
import { formatTimeAgo } from "@renderer/ui/common/formatTimeAgo";
import { SettingsControlRow } from "@renderer/ui/settings/SettingsControlRow";
import { useQuery } from "@tanstack/react-query";
import type { SandboxDomain } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { allowSandboxDomain, clearSandboxDomains } from "../../mutations/sandboxMutations";
import { isDomainAllowed, sandboxPreference } from "../../queries/sandboxPreference";
import { sandboxQueries } from "../../queries/sandboxQueries";
import { RecordedList } from "./RecordedList";
import { useOwnerName } from "./useOwnerName";

/** The domains agents reached or were refused; the latest first. */
export function SandboxDomainList({ projectId }: { projectId: string | null }) {
  const { t } = useTranslation();
  const {
    data: domains,
    error,
    refetch,
  } = useQuery(sandboxQueries.domains(useQueryScope(), projectId), rendererQueryClient);

  return (
    <RecordedList
      title={t("settings.networkLimits.reached.title")}
      description={t("settings.networkLimits.reached.description")}
      emptyText={t("settings.networkLimits.reached.empty")}
      rows={domains?.map((domain) => (
        <DomainRow key={[domain.sessionId, domain.domain, domain.blocked].join("\n")} reached={domain} />
      ))}
      error={error}
      onRetry={() => void refetch()}
      onClear={() => clearSandboxDomains(projectId)}
    />
  );
}

function DomainRow({ reached }: { reached: SandboxDomain }) {
  const { t } = useTranslation();
  const owner = useOwnerName(reached);
  const settings = usePreference(sandboxPreference);
  const allowed = settings ? isDomainAllowed(settings, reached.projectId, reached.domain) : false;
  return (
    <SettingsControlRow
      title={reached.domain}
      description={[
        owner,
        t("settings.networkLimits.reached.count", { count: reached.count }),
        formatTimeAgo(reached.lastAt, t),
      ].join(" · ")}
      control={
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <StatusBadge
            tone={reached.blocked ? "warning" : "neutral"}
            label={t(reached.blocked ? "settings.sandbox.writes.blocked" : "settings.networkLimits.reached.reached")}
          />
          <Button
            size="small"
            disabled={allowed}
            onClick={() => void allowSandboxDomain(reached.projectId || null, reached.domain)}
          >
            {t(allowed ? "settings.sandbox.writes.allowed" : "settings.networkLimits.reached.allow")}
          </Button>
        </Stack>
      }
    />
  );
}
