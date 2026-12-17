import { openLink } from "@renderer/domains/browser";
import { BranchFlow } from "@renderer/ui/git/BranchFlow";
import { PullRequestIcon } from "@renderer/ui/git/PullRequestIcon";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { PullRequestRecord } from "../../queries/pullRequestQueries";
import { PullRequestRow, PullRequestSection } from "./PullRequestSection";

interface Props {
  pastPullRequests: PullRequestRecord[];
  showTopDivider: boolean;
}

/** The workspace's earlier pull requests, newest first, folded under their heading until asked for: each row opens its page. */
export default function PullRequestHistory({ pastPullRequests, showTopDivider }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  if (pastPullRequests.length === 0) {
    return null;
  }

  return (
    <PullRequestSection
      title={t("workspace.pr.history")}
      count={pastPullRequests.length}
      level="pane"
      divided={showTopDivider}
      open={open}
      onToggle={() => setOpen((value) => !value)}
    >
      {pastPullRequests.map((pr) => (
        <PullRequestRow
          key={pr.id}
          icon={
            <PullRequestIcon
              state={pr.state}
              isDraft={(pr.metadata as Record<string, unknown> | null)?.isDraft as boolean | undefined}
              size={14}
            />
          }
          title={`#${pr.prId}${pr.title ? ` ${pr.title}` : ""}`}
          detail={
            pr.branch || pr.baseBranch ? (
              <BranchFlow
                head={pr.branch || t("workspace.info.unavailable")}
                base={pr.baseBranch || t("workspace.info.unavailable")}
              />
            ) : undefined
          }
          url={pr.url}
          onOpen={(url) => void openLink({ url })}
        />
      ))}
    </PullRequestSection>
  );
}
