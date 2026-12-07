import { Box, CircularProgress, IconButton, Tooltip } from "@mui/material";
import { useAgentChatComposer } from "@renderer/app/contracts/agentChat";
import { useWorkspace } from "@renderer/domains/workspace";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuBot } from "react-icons/lu";
import { type PullRequestFeedbackFocus, readPullRequestFeedback } from "../../mutations/pullRequestMutations";

type Props = {
  workspaceId: string;
  pullRequest: WorkspacePullRequest;
  focus: PullRequestFeedbackFocus;
};

/**
 * Hands the workspace's pull request's open feedback to the agent that opened it (its terminal tab or chat), else
 * to the workspace's chat: review comments to analyse, or failed checks with their logs to fix. The agent's input
 * gets the text; the person sends it.
 */
export function SendToAgentButton({ workspaceId, pullRequest, focus }: Props) {
  const { t } = useTranslation();
  const composer = useAgentChatComposer();
  const cwd = useWorkspace(workspaceId)?.localPath ?? "";
  const label = t(`workspace.pr.sendToAgent.${focus}`);
  const send = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const text = await readPullRequestFeedback({ workspaceId, focus });
      const { originTabId: tabId, originSessionId: sessionId } = pullRequest;
      composer.handOff({ workspaceId, cwd, text, tabId, sessionId });
    },
  });

  return (
    <Tooltip title={send.error?.message ?? label}>
      <Box component="span" sx={{ display: "inline-flex" }}>
        {/* Not disabled while it reads: the button keeps focus, so the row keeps showing the spinner. */}
        <IconButton
          aria-label={label}
          aria-busy={send.isPending}
          color={send.error ? "error" : "default"}
          onClick={(event) => {
            event.stopPropagation();
            if (!send.isPending) send.mutate();
          }}
        >
          {send.isPending ? <CircularProgress size={16} color="inherit" /> : <LuBot size={16} />}
        </IconButton>
      </Box>
    </Tooltip>
  );
}
