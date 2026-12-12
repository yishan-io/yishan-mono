import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { gitHubHookKeys, gitHubHookQueries } from "../queries/gitHubHookQueries";

/** The daemon gives a change on GitHub two minutes; a shorter wait would report a failure while it goes on. */
const CHANGE_TIMEOUT_MS = 130_000;

/** The GitHub repositories of the user's projects and their webhooks. */
export function useGitHubReposQuery() {
  return useQuery(gitHubHookQueries.list(useQueryScope()));
}

/** Turns the webhook of a repository on or off; on GitHub, the webhook is added or removed. */
export function useSetGitHubHook(repo: string) {
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (isOn: boolean) => {
      await daemonClient.call(isOn ? "githubHook.install" : "githubHook.remove", { repo }, CHANGE_TIMEOUT_MS);
    },
    // Installing also stores the first allowed user, and a removed webhook may take its row with it.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: gitHubHookKeys.list(scope) }),
        queryClient.invalidateQueries({ queryKey: gitHubHookKeys.senders(scope) }),
      ]),
  });
}

/** The GitHub users whose events may start automations; asked for only when `isEnabled`, as it may call GitHub. */
export function useGitHubSendersQuery(isEnabled: boolean) {
  return useQuery({ ...gitHubHookQueries.senders(useQueryScope()), enabled: isEnabled });
}

/** Replaces the GitHub users whose events may start automations. */
export function useSetGitHubSenders() {
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: (logins: string[]) => daemonClient.call("githubHook.setSenders", { logins }),
    onSuccess: (senders) => queryClient.setQueryData(gitHubHookKeys.senders(scope), senders),
  });
}
