import { AgentToolCard } from "@renderer/ui/agent/tool-cards/AgentToolCard";
import { AskUserToolCard } from "@renderer/ui/agent/tool-cards/AskUserToolCard";
import { AutomationToolCard } from "@renderer/ui/agent/tool-cards/AutomationToolCard";
import { BashToolCard } from "@renderer/ui/agent/tool-cards/BashToolCard";
import { BrowserToolCard } from "@renderer/ui/agent/tool-cards/BrowserToolCard";
import { ClaudeToolCard } from "@renderer/ui/agent/tool-cards/ClaudeToolCard";
import { CodeGraphToolCard } from "@renderer/ui/agent/tool-cards/CodeGraphToolCard";
import { ComputerUseToolCard } from "@renderer/ui/agent/tool-cards/ComputerUseToolCard";
import { DefaultToolCard } from "@renderer/ui/agent/tool-cards/DefaultToolCard";
import { FileListToolCard } from "@renderer/ui/agent/tool-cards/FileListToolCard";
import { LspToolCard } from "@renderer/ui/agent/tool-cards/LspToolCard";
import { MemoryReadToolCard } from "@renderer/ui/agent/tool-cards/MemoryReadToolCard";
import { MemorySaveToolCard } from "@renderer/ui/agent/tool-cards/MemorySaveToolCard";
import { ReadToolCard } from "@renderer/ui/agent/tool-cards/ReadToolCard";
import { ToolSearchToolCard } from "@renderer/ui/agent/tool-cards/ToolSearchToolCard";
import { WebFetchToolCard } from "@renderer/ui/agent/tool-cards/WebFetchToolCard";
import { WorkspaceCreateToolCard } from "@renderer/ui/agent/tool-cards/WorkspaceCreateToolCard";
import { WorkspaceListToolCard } from "@renderer/ui/agent/tool-cards/WorkspaceListToolCard";
import { WorkspaceToolCard } from "@renderer/ui/agent/tool-cards/WorkspaceToolCard";
import { useTranslation } from "react-i18next";
import { AgentMarkdownContent } from "../transcript/AgentMarkdownContent";
import { parseAskUserCall } from "./askUser";
import { parseAutomationCall } from "./automation";
import { parseBrowserCall } from "./browser";
import { parseCodeGraphCall } from "./codeGraph";
import { parseComputerUseCall } from "./computerUse";
import { DiffToolCall } from "./DiffToolCall";
import { buildReadSummary, getSkillName } from "./diff";
import { parseFileListCall } from "./fileList";
import { GrepToolCall } from "./GrepToolCall";
import { parseLspCall } from "./lsp";
import { McpToolCall } from "./McpToolCall";
import { MemorySearchToolCall } from "./MemorySearchToolCall";
import { getArgumentsSummary } from "./mcp";
import { parseMemoryReadTitle, parseMemorySave } from "./memory";
import { TaskToolCall } from "./TaskToolCall";
import { getToolActionKey } from "./toolAction";
import { type AgentToolCallCardProps, getString } from "./toolCall";
import { getToolSearchOutput } from "./toolSearch";
import { formatWebSearchOutput } from "./webSearch";
import { getWorkspaceListLabel, parseWorkspaceCreateCall } from "./workspace";

/** Picks the card for one agent tool call and fills it from the call. */
export function AgentToolCallCard(props: AgentToolCallCardProps) {
  const { t } = useTranslation();
  const { toolCall, renderer, result, isError, workspacePath, navigationTarget, onOpenCompletedSubagent } = props;
  const { name, arguments: args } = toolCall;
  const output = result?.text ?? "";
  const actionKey = getToolActionKey(name, args);
  const action = actionKey ? t(`agentChat.toolCard.actions.${actionKey}`) : undefined;
  const outcome = { output, isError };

  switch (renderer.kind) {
    case "bash":
      return (
        <BashToolCard command={renderer.command} {...outcome} action={action} background={props.backgroundCommand} />
      );
    case "read": {
      const { pathLabel, lineRange } = buildReadSummary(renderer.path, args.offset, args.limit, workspacePath);
      return (
        <ReadToolCard
          path={pathLabel}
          lineRange={lineRange}
          skillName={getSkillName(renderer.path)}
          {...outcome}
          action={action}
        />
      );
    }
    case "diff":
      return <DiffToolCall {...props} path={renderer.path} action={action} />;
    case "grep":
      return <GrepToolCall {...props} pattern={renderer.pattern} action={action} />;
    case "find":
    case "ls":
      return <FileListToolCard {...parseFileListCall(renderer, args, workspacePath)} {...outcome} action={action} />;
    case "codeGraph":
      return <CodeGraphToolCard {...parseCodeGraphCall(name, args)} {...outcome} action={action} />;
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
      return (
        <MemoryReadToolCard
          slug={renderer.slug}
          scope={renderer.scope}
          title={parseMemoryReadTitle(result)}
          {...outcome}
          action={action}
        />
      );
    case "memorySearch":
      return <MemorySearchToolCall {...props} query={renderer.query} action={action} />;
    case "toolSearch":
      return (
        <ToolSearchToolCard
          mode={renderer.mode}
          subject={renderer.subject}
          output={getToolSearchOutput(result)}
          isError={isError}
        />
      );
    case "claudeTool": {
      const isSearchResult = renderer.tool === "WebSearch" && renderer.output !== "" && !isError;
      return (
        <ClaudeToolCard
          tool={renderer.tool}
          subject={renderer.subject}
          detail={renderer.detail}
          output={renderer.output}
          isError={isError}
          action={action}
        >
          {isSearchResult ? (
            <AgentMarkdownContent content={formatWebSearchOutput(renderer.output)} workspacePath={workspacePath} />
          ) : null}
        </ClaudeToolCard>
      );
    }
    case "memorySave":
      return <MemorySaveToolCard {...parseMemorySave(args, result)} {...outcome} action={action} />;
    case "askUser":
      return <AskUserToolCard {...parseAskUserCall(args, result)} isError={isError} />;
    case "lsp":
      return <LspToolCard {...parseLspCall(name, output)} {...outcome} action={action} />;
    case "workspace":
      switch (renderer.toolName) {
        case "workspace_list":
          return (
            <WorkspaceListToolCard
              label={getWorkspaceListLabel(output)}
              projectId={getString(args, "projectId")}
              {...outcome}
              action={action}
            />
          );
        case "workspace_create":
          return <WorkspaceCreateToolCard {...parseWorkspaceCreateCall(props)} {...outcome} action={action} />;
        case "workspace_find":
        case "workspace_close":
          return (
            <WorkspaceToolCard
              operation={renderer.toolName === "workspace_find" ? "find" : "close"}
              workspaceId={getString(args, "workspaceId") ?? "workspace"}
              {...outcome}
              action={action}
            />
          );
      }
      break;
    case "task":
      return <TaskToolCall toolName={name} args={args} {...outcome} action={action} />;
    case "automation":
      return <AutomationToolCard {...parseAutomationCall(name, args, result)} {...outcome} action={action} />;
    case "webFetch": {
      const isBatch = Array.isArray(args.pages) && args.pages.length > 0;
      const pageCount = renderer.urls.length;
      return (
        <WebFetchToolCard
          label={isBatch ? t("agentChat.toolCard.pageCount", { count: pageCount }) : renderer.urls[0]}
          {...outcome}
          action={action}
        >
          <AgentMarkdownContent content={output} workspacePath={workspacePath} />
        </WebFetchToolCard>
      );
    }
    case "browser":
      return <BrowserToolCard {...parseBrowserCall(name, args, result)} {...outcome} />;
    case "generic":
      return (
        <DefaultToolCard
          name={name}
          summary={getArgumentsSummary(args)}
          args={JSON.stringify(args, null, 2)}
          {...outcome}
        />
      );
    case "computerUse":
      return <ComputerUseToolCard {...parseComputerUseCall(renderer.tool, args, output)} {...outcome} />;
    case "mcp":
      return (
        <McpToolCall
          server={renderer.server}
          tool={renderer.tool}
          toolCall={toolCall}
          result={result}
          isError={isError}
        />
      );
  }
}
