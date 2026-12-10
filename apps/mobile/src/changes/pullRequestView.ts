import type { GitPullRequestCheck, WorkspacePullRequest } from "@yishan-io/core/daemon/generated";
import { type CheckStateKind, checkStateKind, livePrStatus } from "@yishan-io/core/git";
import type { ReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";
import type { TFunction } from "i18next";

/** The pull request's state as one word: open, draft, approved, merged or closed. */
export function pullRequestStateLabel(pr: WorkspacePullRequest, t: TFunction): string {
  return t(`workspace.pr.state.${livePrStatus(pr)}`);
}

/**
 * The pull request state's color, as the desktop's `pullRequestStateColor`: purple merged, red closed, gray draft,
 * teal approved, green open.
 */
export function pullRequestStateColor(pr: WorkspacePullRequest, tokens: ReactNativeThemeTokens): string {
  const status = livePrStatus(pr);
  if (status === "merged") return tokens.colors.tag.purple;
  if (status === "closed") return tokens.colors.tag.red;
  if (status === "draft") return tokens.colors.textSecondary;
  if (status === "approved") return tokens.colors.tag.teal;
  return tokens.colors.tag.green;
}

/** Checks in the order that matters: failed first, then running, waiting, passed and skipped. */
const ORDER: Record<CheckStateKind, number> = { failure: 0, running: 1, waiting: 2, success: 3, skipped: 4 };

export function sortChecks(checks: GitPullRequestCheck[]): GitPullRequestCheck[] {
  return [...checks].sort((a, b) => ORDER[checkStateKind(a.state)] - ORDER[checkStateKind(b.state)]);
}

/** A line summing up the checks, and what it says about them. */
export function checksSummary(
  checks: GitPullRequestCheck[],
  t: TFunction,
): { text: string; kind: CheckStateKind } | null {
  if (checks.length === 0) return null;
  const kinds = checks.map((check) => checkStateKind(check.state));
  const failed = kinds.filter((kind) => kind === "failure").length;
  if (failed > 0) return { text: t("workspace.pr.checksFailed", { count: failed }), kind: "failure" };
  const pending = kinds.filter((kind) => kind === "running" || kind === "waiting").length;
  if (pending > 0) return { text: t("workspace.pr.checksRunning", { count: pending }), kind: "running" };
  const passed = kinds.filter((kind) => kind === "success").length;
  const total = checks.length - kinds.filter((k) => k === "skipped").length;
  return { text: t("workspace.pr.checksPassed", { passed, total }), kind: "success" };
}

/** What the reviewers said, in a few words. */
export function reviewSummary(pr: WorkspacePullRequest, t: TFunction): string {
  const decision = (pr.reviewDecision ?? "").toUpperCase();
  const parts: string[] = [];
  if (decision === "APPROVED") parts.push(t("workspace.pr.approved"));
  else if (decision === "CHANGES_REQUESTED") parts.push(t("workspace.pr.attention.changes-requested"));
  else if (decision === "REVIEW_REQUIRED") parts.push(t("workspace.pr.reviewRequired"));
  const threads = pr.unresolvedReviewThreads ?? 0;
  if (threads > 0) parts.push(t("workspace.pr.attention.unresolved-threads", { count: threads }));
  if ((pr.mergeable ?? "").toUpperCase() === "CONFLICTING") parts.push(t("workspace.pr.attention.conflict"));
  return parts.join(" · ");
}
