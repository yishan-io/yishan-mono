import type { QueryScope } from "@renderer/domains/session";
import { requestJson } from "@renderer/transport/rest/client";
import { queryOptions } from "@tanstack/react-query";

type VoiceUsage = {
  quotaMinutes: number;
  usedSeconds: number;
  remainingSeconds: number;
};

export const voiceQueries = {
  /** Voice input the cloud organization used this month; nothing without one. */
  usage: (scope: QueryScope, organizationId: string | undefined) =>
    queryOptions({
      queryKey: [scope, "voice-usage", organizationId ?? null],
      queryFn: async () =>
        (await requestJson<{ usage: VoiceUsage }>(`/orgs/${organizationId}/voice-transcribe/usage`)).usage,
      enabled: Boolean(organizationId),
    }),
};
