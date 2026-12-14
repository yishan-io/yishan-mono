import { Stack } from "@mui/material";
import { usePreference } from "@renderer/domains/preferences";
import { useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { SandboxDomain } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { allowSandboxDomain, dismissBlockedDomain } from "../../../mutations/sandboxMutations";
import { isDomainAllowed, networkModeOf, sandboxPreference } from "../../../queries/sandboxPreference";
import { sandboxQueries } from "../../../queries/sandboxQueries";
import { BlockedEntry } from "./BlockedEntry";
import { AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX } from "./ContentLayout";

/** The domains the network limits refused this chat and still would, each with a way to allow it. */
export function BlockedDomains({ sessionId }: { sessionId: string }) {
  const settings = usePreference(sandboxPreference);
  const { data: domains } = useQuery(sandboxQueries.chatDomains(useQueryScope(), sessionId), rendererQueryClient);
  if (!settings || !domains) return null;

  const blocked = domains.filter(
    ({ domain, projectId, blocked, dismissed }) =>
      blocked &&
      !dismissed &&
      networkModeOf(settings, projectId) === "enforce" &&
      !isDomainAllowed(settings, projectId, domain),
  );
  if (blocked.length === 0) return null;

  return (
    <Stack
      spacing={1}
      sx={{
        px: 2,
        pb: 1,
        maxWidth: AGENT_CHAT_FIXED_CONTENT_MAX_WIDTH_PX,
        width: "100%",
        alignSelf: "center",
        maxHeight: "30%",
        overflowY: "auto",
        flexShrink: 0,
      }}
    >
      {blocked.map((domain) => (
        <BlockedDomain key={domain.domain} blocked={domain} />
      ))}
    </Stack>
  );
}

function BlockedDomain({ blocked: { sessionId, projectId, domain } }: { blocked: SandboxDomain }) {
  const { t } = useTranslation();
  const allow = useMutation({ mutationFn: () => allowSandboxDomain(projectId || null, domain) }, rendererQueryClient);
  const dismiss = useMutation({ mutationFn: () => dismissBlockedDomain(sessionId, domain) }, rendererQueryClient);
  return (
    <BlockedEntry
      message={t("agentChat.blocked.domain", { domain })}
      allowLabel={t(projectId ? "agentChat.blocked.allowInProject" : "agentChat.blocked.allow")}
      error={(allow.error ?? dismiss.error)?.message}
      busy={allow.isPending || dismiss.isPending}
      onAllow={() => allow.mutate()}
      onDismiss={() => dismiss.mutate()}
    />
  );
}
