import { agentLimitsPath } from "@renderer/app/contracts/agentLimits";
import { usePreference } from "@renderer/domains/preferences";
import { useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { SandboxDomain } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { allowSandboxDomain, dismissBlockedDomain } from "../../../mutations/sandboxMutations";
import { isDomainAllowed, networkModeOf, sandboxPreference } from "../../../queries/sandboxPreference";
import { sandboxQueries } from "../../../queries/sandboxQueries";
import { BlockedEntry } from "./BlockedEntry";

/** The domains the network limits refused this chat and still would. */
export function useBlockedDomains(sessionId: string): SandboxDomain[] {
  const settings = usePreference(sandboxPreference);
  const { data: domains } = useQuery(sandboxQueries.chatDomains(useQueryScope(), sessionId), rendererQueryClient);
  if (!settings || !domains) return [];
  return domains.filter(
    ({ domain, projectId, blocked, dismissed }) =>
      blocked &&
      !dismissed &&
      networkModeOf(settings, projectId) === "enforce" &&
      !isDomainAllowed(settings, projectId, domain),
  );
}

/** One refused domain, with a way to allow it. */
export function BlockedDomain({ blocked: { sessionId, projectId, domain } }: { blocked: SandboxDomain }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const allow = useMutation({ mutationFn: () => allowSandboxDomain(projectId || null, domain) }, rendererQueryClient);
  const dismiss = useMutation({ mutationFn: () => dismissBlockedDomain(sessionId, domain) }, rendererQueryClient);
  return (
    <BlockedEntry
      message={t("agentChat.blocked.domain", { domain })}
      allow={{
        label: t(projectId ? "agentChat.blocked.allowInProject" : "agentChat.blocked.allow"),
        onAllow: () => allow.mutate(),
      }}
      error={(allow.error ?? dismiss.error)?.message}
      busy={allow.isPending || dismiss.isPending}
      onDismiss={() => dismiss.mutate()}
      onOpenLimits={() => navigate(agentLimitsPath(projectId))}
    />
  );
}
