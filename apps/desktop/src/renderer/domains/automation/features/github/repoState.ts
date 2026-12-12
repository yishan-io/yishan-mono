import type { StatusTone } from "@renderer/ui/common/StatusBadge";
import type { GitHubHookRepo } from "@yishan-io/core/daemon/generated";

type RepoBadge = { tone: StatusTone; labelKey: string };

/** The badge of each webhook state; a repository without a webhook has none. */
const BADGES: Record<string, RepoBadge> = {
  installing: { tone: "neutral", labelKey: "settings.eventSources.github.state.installing" },
  active: { tone: "success", labelKey: "settings.eventSources.github.state.active" },
  failing: { tone: "warning", labelKey: "settings.eventSources.github.state.failing" },
  no_admin: { tone: "warning", labelKey: "settings.eventSources.github.state.noAdmin" },
};

/** The badge of a repository's webhook, or undefined while it is off. */
export function repoBadge(repo: GitHubHookRepo): RepoBadge | undefined {
  return BADGES[repo.state];
}

/** True when the repository has a webhook on GitHub, also one that fails. */
export function isHookOn(repo: GitHubHookRepo): boolean {
  return repo.state !== "off" && repo.state !== "no_admin";
}

/** The GitHub repository of a project, or undefined when the project is not on GitHub. */
export function repoOfProject(repos: GitHubHookRepo[] | undefined, projectId: string): GitHubHookRepo | undefined {
  return repos?.find((repo) => repo.projectIds.includes(projectId));
}
