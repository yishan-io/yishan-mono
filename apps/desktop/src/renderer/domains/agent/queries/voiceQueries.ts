import type { QueryScope } from "@renderer/domains/session";
import { requestJson } from "@renderer/transport/rest/client";
import { queryOptions } from "@tanstack/react-query";

type VoiceUsage = {
  quotaMinutes: number;
  usedSeconds: number;
  remainingSeconds: number;
};

export const voiceQueries = {
  /** Voice input the organization used this month. */
  usage: (scope: QueryScope) =>
    queryOptions({
      queryKey: [scope, "voice-usage"],
      queryFn: async () =>
        (await requestJson<{ usage: VoiceUsage }>(`/orgs/${scope.organizationId}/voice-transcribe/usage`)).usage,
      enabled: scope.organizationId !== null,
    }),
};
