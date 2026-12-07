import { Box } from "@mui/material";
import { openLink } from "@renderer/domains/browser";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuMessageSquare } from "react-icons/lu";
import { PULL_REQUEST_INSET, PullRequestRow } from "./PullRequestSection";

type Props = {
  pullRequest: WorkspacePullRequest;
  /** A button at the end of the row. */
  action?: ReactNode;
};

/**
 * The pull request's unresolved review threads, whatever else it waits for; the row opens its conversation on
 * GitHub, where the person reads them. Nothing without one.
 */
export function ReviewThreads({ pullRequest, action }: Props) {
  const { t } = useTranslation();
  const count = pullRequest.unresolvedReviewThreads ?? 0;
  if (count === 0) return null;

  return (
    <Box sx={{ pl: PULL_REQUEST_INSET, mx: -1 }}>
      <PullRequestRow
        icon={
          <Box sx={{ color: "warning.main", display: "inline-flex" }}>
            <LuMessageSquare size={14} />
          </Box>
        }
        title={t("workspace.pr.attention.unresolved-threads", { count })}
        url={pullRequest.url}
        onOpen={(url) => void openLink({ url })}
        action={action}
      />
    </Box>
  );
}
