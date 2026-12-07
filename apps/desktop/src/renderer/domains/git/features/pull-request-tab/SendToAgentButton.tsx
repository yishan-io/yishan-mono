import { Box, IconButton, Tooltip } from "@mui/material";
import { useAgentChatComposer } from "@renderer/app/contracts/agentChat";
import { useWorkspace } from "@renderer/domains/workspace";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuBot } from "react-icons/lu";
import { type PullRequestFeedbackFocus, readPullRequestFeedback } from "../../mutations/pullRequestMutations";
import { pullRequestQueries } from "../../queries/pullRequestQueries";
import { isSamePullRequest, pullRequestReference } from "../../queries/trackedPullRequests";

type Props = {
  workspaceId: string;
  pullRequest: WorkspacePullRequest;
  focus: PullRequestFeedbackFocus;
};

/**
 * Hands a pull request's open feedback to the agent that opened it (its terminal tab or chat), else to the
 * workspace's chat: review comments to analyse, or failed checks with their logs to fix. The agent's input gets
 * the text; the person sends it.
 */
export function SendToAgentButton({ workspaceId, pullRequest, focus }: Props) {
  const { t } = useTranslation();
  const composer = useAgentChatComposer();
  const cwd = useWorkspace(workspaceId)?.localPath ?? "";
  const { data: tracked } = useQuery({ ...pullRequestQueries.tracked(workspaceId), enabled: false });
  const origin = tracked?.pullRequests.find((entry) => isSamePullRequest(entry.pullRequest, pullRequest));
  const label = t(`workspace.pr.sendToAgent.${focus}`);
  const send = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const text = await readPullRequestFeedback({ workspaceId, reference: pullRequestReference(pullRequest), focus });
      composer.handOff({ workspaceId, cwd, text, tabId: origin?.originTabId, sessionId: origin?.originSessionId });
    },
  });

  return (
    <Tooltip title={send.error?.message ?? label}>
      <Box component="span" sx={{ display: "inline-flex" }}>
        <IconButton
          aria-label={label}
          disabled={send.isPending}
          color={send.error ? "error" : "default"}
          onClick={(event) => {
            event.stopPropagation();
            send.mutate();
          }}
        >
          <LuBot size={16} />
        </IconButton>
      </Box>
    </Tooltip>
  );
}
