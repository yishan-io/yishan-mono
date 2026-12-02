import { AgentToolCard } from "@renderer/ui/agent/tool-cards/AgentToolCard";
import { AskUserToolCard } from "@renderer/ui/agent/tool-cards/AskUserToolCard";
import { BashToolCard } from "@renderer/ui/agent/tool-cards/BashToolCard";
import { CodeGraphToolCard } from "@renderer/ui/agent/tool-cards/CodeGraphToolCard";
import { DefaultToolCard } from "@renderer/ui/agent/tool-cards/DefaultToolCard";
import { LspToolCard } from "@renderer/ui/agent/tool-cards/LspToolCard";
import { MemoryReadToolCard } from "@renderer/ui/agent/tool-cards/MemoryReadToolCard";
import { MemoryStoreToolCard } from "@renderer/ui/agent/tool-cards/MemoryStoreToolCard";
import { ReadToolCard } from "@renderer/ui/agent/tool-cards/ReadToolCard";
import { TaskToolCard } from "@renderer/ui/agent/tool-cards/TaskToolCard";
import { WebFetchToolCard } from "@renderer/ui/agent/tool-cards/WebFetchToolCard";
import { WorkspaceCreateToolCard } from "@renderer/ui/agent/tool-cards/WorkspaceCreateToolCard";
import { WorkspaceListToolCard } from "@renderer/ui/agent/tool-cards/WorkspaceListToolCard";
import { WorkspaceToolCard } from "@renderer/ui/agent/tool-cards/WorkspaceToolCard";
import { useTranslation } from "react-i18next";
import { AgentMarkdownContent } from "../transcript/AgentMarkdownContent";
import { DiffToolCall } from "./DiffToolCall";
import { GrepToolCall } from "./GrepToolCall";
import { MemorySearchToolCall } from "./MemorySearchToolCall";
import { parseAskUserCall } from "./askUser";
import { parseCodeGraphCall } from "./codeGraph";
import { buildReadSummary, extractResultText, getSkillName } from "./diff";
import { parseLspCall } from "./lsp";
import { parseMemoryStore } from "./memory";
import type { AgentToolCallCardProps } from "./summary";
import { parseTaskCall } from "./task";
import { getStringArgument, getWorkspaceListLabel, parseWorkspaceCreateCall } from "./workspace";

/** Picks the card for one agent tool call and fills it from the call. */
export function AgentToolCallCard(props: AgentToolCallCardProps) {
  const { t } = useTranslation();
  const { toolCall, renderer, result, isError, workspacePath, navigationTarget, onOpenCompletedSubagent } = props;
  const { name, arguments: args } = toolCall;
  const output = extractResultText(result);
  const outcome = { output, isError };

  switch (renderer.kind) {
    case "bash":
      return <BashToolCard command={renderer.command} {...outcome} />;
    case "read": {
      const { pathLabel, lineRange } = buildReadSummary(renderer.path, args.offset, args.limit, workspacePath);
      return (
        <ReadToolCard path={pathLabel} lineRange={lineRange} skillName={getSkillName(renderer.path)} {...outcome} />
      );
    }
    case "diff":
      return <DiffToolCall {...props} path={renderer.path} />;
    case "grep":
      return <GrepToolCall {...props} pattern={renderer.pattern} />;
    case "codeGraph":
      return <CodeGraphToolCard {...parseCodeGraphCall(name, args)} {...outcome} />;
    case "agent":
      return (
        <AgentToolCard
          agentName={props.agentLabel}
          prompt={renderer.prompt}
          status={props.agentStatusLabel}
          // fire-and-forget: navigation is owned by the caller.
          onOpen={
            navigationTarget && onOpenCompletedSubagent
              ? () => void onOpenCompletedSubagent(navigationTarget)
              : undefined
          }
          {...outcome}
        />
      );
    case "memoryRead":
      return <MemoryReadToolCard path={renderer.path} {...outcome} />;
    case "memorySearch":
      return <MemorySearchToolCall {...props} query={renderer.query} />;
    case "memoryStore":
      return <MemoryStoreToolCard {...parseMemoryStore(args, result)} {...outcome} />;
    case "askUser":
      return <AskUserToolCard {...parseAskUserCall(args, result)} isError={isError} />;
    case "lsp":
      return <LspToolCard {...parseLspCall(name, output)} {...outcome} />;
    case "workspace":
      switch (renderer.toolName) {
        case "workspace_list":
          return (
            <WorkspaceListToolCard
              label={getWorkspaceListLabel(output)}
              projectId={getStringArgument(args, "projectId")}
              {...outcome}
            />
          );
        case "workspace_create":
          return <WorkspaceCreateToolCard {...parseWorkspaceCreateCall(props)} {...outcome} />;
        case "workspace_find":
        case "workspace_close":
          return (
            <WorkspaceToolCard
              operation={renderer.toolName === "workspace_find" ? "find" : "close"}
              workspaceId={getStringArgument(args, "workspaceId") ?? "workspace"}
              {...outcome}
            />
          );
      }
      break;
    case "task":
      return <TaskToolCard {...parseTaskCall(name, args)} {...outcome} />;
    case "webFetch": {
      const isBatch = Array.isArray(args.pages) && args.pages.length > 0;
      const pageCount = renderer.urls.length;
      return (
        <WebFetchToolCard
          label={isBatch ? t("agentChat.toolCard.pageCount", { count: pageCount }) : renderer.urls[0]}
          {...outcome}
        >
          <AgentMarkdownContent content={output} workspacePath={workspacePath} />
        </WebFetchToolCard>
      );
    }
    case "generic":
      return <DefaultToolCard name={name} args={JSON.stringify(args, null, 2)} {...outcome} />;
  }
}
