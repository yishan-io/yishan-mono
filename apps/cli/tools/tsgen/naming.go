package main

import (
	"fmt"
	"reflect"
	"regexp"
	"sort"
	"strings"
)

// reservedNames cannot be used for a generated type: they are emitted by the
// generator itself or are TypeScript globals the output relies on.
var reservedNames = map[string]bool{
	"DaemonMethods": true, "Record": true, "Date": true, "Array": true, "Promise": true,
}

var identifierPattern = regexp.MustCompile(`^[A-Za-z_$][A-Za-z0-9_$]*$`)

func propertyName(name string) string {
	if identifierPattern.MatchString(name) {
		return name
	}
	return fmt.Sprintf("%q", name)
}

// tsNames are the explicit TS names of Go types, keyed by "pkgpath.Type". A name
// collision between two Go types is an error until a human picks the TS name of
// (at least) one of them here.
var tsNames = map[string]string{
	// nativeagent/service: the Yishan agent's session protocol.
	"yishan/apps/cli/internal/nativeagent/service.ModelInfo": "AgentSessionModelInfo",
	"yishan/apps/cli/internal/workspace.Record":              "WorkspaceRecord", // the stored record
	"yishan/apps/cli/internal/workspace.Workspace":           "Workspace",       // the runtime workspace
	// workspace: types renamed to drop the Workspace prefix keep their TS names.
	"yishan/apps/cli/internal/workspace.PullRequest": "WorkspacePullRequest",
	"yishan/apps/cli/internal/project.CreateResult":  "ProjectCreateResult",
	// automation: the hub's rules as clients see them.
	"yishan/apps/cli/internal/automation.Trigger":      "AutomationTrigger",
	"yishan/apps/cli/internal/automation.Schedule":     "AutomationScheduleSettings",
	"yishan/apps/cli/internal/automation.Action":       "AutomationAction",
	"yishan/apps/cli/internal/automation.AgentRun":     "AutomationAgentRunSettings",
	"yishan/apps/cli/internal/automation.LastRun":      "AutomationLastRun",
	"yishan/apps/cli/internal/automation.Event":        "AutomationEvent",
	"yishan/apps/cli/internal/automation.Run":          "AutomationRun",
	"yishan/apps/cli/internal/automation.RunNowResult": "AutomationRunNowResult",
	"yishan/apps/cli/internal/automation.TriggerType":  "AutomationTriggerType",
	"yishan/apps/cli/internal/automation.Variable":     "AutomationVariable",

	// webhook: the URLs other services send events to.
	"yishan/apps/cli/internal/automation/sources/webhook.Webhook":           "Webhook",
	"yishan/apps/cli/internal/automation/sources/webhook.CreateParams":      "WebhookCreateParams",
	"yishan/apps/cli/internal/automation/sources/webhook.RefParams":         "WebhookRefParams",
	"yishan/apps/cli/internal/automation/sources/webhook.CreateResult":      "WebhookCreateResult",
	"yishan/apps/cli/internal/automation/sources/webhook.RecentTypesParams": "WebhookRecentTypesParams",

	// githubHook: the webhooks installed on the user's GitHub repositories.
	"yishan/apps/cli/internal/automation/sources/github.Repo":       "GitHubHookRepo",
	"yishan/apps/cli/internal/automation/sources/github.RepoParams": "GitHubHookRepoParams",
	"yishan/apps/cli/internal/automation/sources/github.Senders":    "GitHubHookSenders",

	// browser: the browser host protocol.
	"yishan/apps/cli/internal/browser.AttachHostResult": "BrowserAttachHostResult",
	"yishan/apps/cli/internal/browser.RespondParams":    "BrowserRespondParams",
	"yishan/apps/cli/internal/browser.CallParams":       "BrowserCallParams",
	// computeruse: computer use status.
	"yishan/apps/cli/internal/computeruse.Status":      "ComputerUseStatus",
	"yishan/apps/cli/internal/computeruse.Permissions": "ComputerUsePermissions",
	// sandbox: where agents may write and what they reach, and their writes
	// and domains.
	"yishan/apps/cli/internal/sandbox.Status":              "SandboxStatus",
	"yishan/apps/cli/internal/sandbox.Write":               "SandboxWrite",
	"yishan/apps/cli/internal/sandbox.ListWritesParams":    "SandboxListWritesParams",
	"yishan/apps/cli/internal/sandbox.ListWritesResult":    "SandboxListWritesResult",
	"yishan/apps/cli/internal/sandbox.Domain":              "SandboxDomain",
	"yishan/apps/cli/internal/sandbox.ListDomainsParams":   "SandboxListDomainsParams",
	"yishan/apps/cli/internal/sandbox.ListDomainsResult":   "SandboxListDomainsResult",
	"yishan/apps/cli/internal/sandbox.ClearDomainsParams":  "SandboxClearDomainsParams",
	"yishan/apps/cli/internal/sandbox.DismissDomainParams": "SandboxDismissDomainParams",
	"yishan/apps/cli/internal/sandbox.DismissWriteParams":  "SandboxDismissWriteParams",
	// subscriptionusage: Claude and Codex subscription limits, DeepSeek balance.
	"yishan/apps/cli/internal/subscriptionusage.Snapshot":        "SubscriptionUsageSnapshot",
	"yishan/apps/cli/internal/subscriptionusage.Window":          "SubscriptionUsageWindow",
	"yishan/apps/cli/internal/subscriptionusage.Credits":         "SubscriptionUsageCredits",
	"yishan/apps/cli/internal/subscriptionusage.ListResult":      "SubscriptionUsageListResult",
	"yishan/apps/cli/internal/subscriptionusage.Balance":         "SubscriptionUsageBalance",
	"yishan/apps/cli/internal/subscriptionusage.CurrencyBalance": "SubscriptionUsageCurrencyBalance",
	// sidequestion: questions asked beside an agent chat.
	"yishan/apps/cli/internal/agent/sidequestion.Item":         "SideQuestion",
	"yishan/apps/cli/internal/agent/sidequestion.Exchange":     "SideQuestionExchange",
	"yishan/apps/cli/internal/agent/sidequestion.Quote":        "SideQuestionQuote",
	"yishan/apps/cli/internal/agent/sidequestion.ListParams":   "SideQuestionListParams",
	"yishan/apps/cli/internal/agent/sidequestion.ListResult":   "SideQuestionListResult",
	"yishan/apps/cli/internal/agent/sidequestion.AskParams":    "SideQuestionAskParams",
	"yishan/apps/cli/internal/agent/sidequestion.RefParams":    "SideQuestionRefParams",
	"yishan/apps/cli/internal/agent/sidequestion.ActionResult": "SideQuestionActionResult",
	// points: the points of an agent chat and where each one stands.
	"yishan/apps/cli/internal/agent/points.Point":              "ConversationPoint",
	"yishan/apps/cli/internal/agent/points.Fact":               "ConversationPointFact",
	"yishan/apps/cli/internal/agent/points.ListParams":         "ConversationPointListParams",
	"yishan/apps/cli/internal/agent/points.ListResult":         "ConversationPointListResult",
	"yishan/apps/cli/internal/agent/points.RefreshParams":      "ConversationPointRefreshParams",
	"yishan/apps/cli/internal/agent/points.RefParams":          "ConversationPointRefParams",
	"yishan/apps/cli/internal/agent/points.ActionResult":       "ConversationPointActionResult",
	"yishan/apps/cli/internal/agent/points.Config":             "ConversationPointConfig",
	"yishan/apps/cli/internal/agent/points.UpdateConfigParams": "ConversationPointUpdateConfigParams",
	// localtask: params and results renamed to drop the LocalTask prefix.
	"yishan/apps/cli/internal/localtask.TemplatesResult":        "LocalTaskTemplatesResult",
	"yishan/apps/cli/internal/localtask.SetTemplatesParams":     "LocalTaskSetTemplatesParams",
	"yishan/apps/cli/internal/localtask.CreateParams":           "LocalTaskCreateParams",
	"yishan/apps/cli/internal/localtask.IDParams":               "LocalTaskIDParams",
	"yishan/apps/cli/internal/localtask.ListProjectionParams":   "LocalTaskListProjectionParams",
	"yishan/apps/cli/internal/localtask.ListParams":             "LocalTaskListParams",
	"yishan/apps/cli/internal/localtask.UpdateTagColorParams":   "LocalTaskUpdateTagColorParams",
	"yishan/apps/cli/internal/localtask.CreateTagParams":        "LocalTaskCreateTagParams",
	"yishan/apps/cli/internal/localtask.RenameTagParams":        "LocalTaskRenameTagParams",
	"yishan/apps/cli/internal/localtask.DeleteTagParams":        "LocalTaskDeleteTagParams",
	"yishan/apps/cli/internal/localtask.RenameTagResult":        "LocalTaskRenameTagResult",
	"yishan/apps/cli/internal/localtask.DeleteTagResult":        "LocalTaskDeleteTagResult",
	"yishan/apps/cli/internal/localtask.UpdateParams":           "LocalTaskUpdateParams",
	"yishan/apps/cli/internal/localtask.SearchParams":           "LocalTaskSearchParams",
	"yishan/apps/cli/internal/localtask.LinkWorkspaceParams":    "LocalTaskLinkWorkspaceParams",
	"yishan/apps/cli/internal/localtask.LinkIDParams":           "LocalTaskLinkIDParams",
	"yishan/apps/cli/internal/localtask.UpdateLinkStatusParams": "LocalTaskUpdateLinkStatusParams",
	"yishan/apps/cli/internal/localtask.WorkspaceIDParams":      "LocalTaskWorkspaceIDParams",
	"yishan/apps/cli/internal/localtask.ReadDocumentParams":     "LocalTaskReadDocumentParams",
	"yishan/apps/cli/internal/localtask.WriteDocumentParams":    "LocalTaskWriteDocumentParams",
	"yishan/apps/cli/internal/localtask.AppendNoteParams":       "LocalTaskAppendNoteParams",
	"yishan/apps/cli/internal/localtask.FinishParams":           "LocalTaskFinishParams",
	"yishan/apps/cli/internal/localtask.DocumentResult":         "LocalTaskDocumentResult",
	"yishan/apps/cli/internal/localtask.DocumentWriteResult":    "LocalTaskDocumentWriteResult",
	"yishan/apps/cli/internal/localtask.FinishResult":           "LocalTaskFinishResult",
	// git: types renamed to drop the package prefix keep their TS names.
	"yishan/apps/cli/internal/git.fileChange":               "GitChange",
	"yishan/apps/cli/internal/git.ChangesBySection":         "GitChangesBySection",
	"yishan/apps/cli/internal/git.BranchStatus":             "GitBranchStatus",
	"yishan/apps/cli/internal/github.PullRequestCheck":      "GitPullRequestCheck",
	"yishan/apps/cli/internal/github.PullRequestDeployment": "GitPullRequestDeployment",
	"yishan/apps/cli/internal/git.commitFile":               "GitCommitFile",
	"yishan/apps/cli/internal/git.commit":                   "GitCommit",
	"yishan/apps/cli/internal/git.CommitComparison":         "GitCommitComparison",
	"yishan/apps/cli/internal/git.BranchDiffSummary":        "GitBranchDiffSummary",
	"yishan/apps/cli/internal/git.DiffContent":              "GitDiffContent",
	"yishan/apps/cli/internal/git.BranchList":               "GitBranchList",
	"yishan/apps/cli/internal/git.InspectResult":            "GitInspectResult",
	// files: types renamed to drop the File prefix keep their TS names.
	"yishan/apps/cli/internal/files.Entry":        "FileEntry",
	"yishan/apps/cli/internal/files.SearchResult": "FileSearchResult",
	// project: types renamed to drop the Project prefix keep their TS names.
	"yishan/apps/cli/internal/project.Command":        "ProjectCommand",
	"yishan/apps/cli/internal/project.WithWorkspaces": "ProjectWithWorkspaces",
	// preferences: params renamed to drop the Preferences prefix keep their TS names.
	"yishan/apps/cli/internal/preferences.GetParams": "PreferencesGetParams",
	"yishan/apps/cli/internal/preferences.SetParams": "PreferencesSetParams",
	// memory: types without the Memory prefix get it in TS.
	"yishan/apps/cli/internal/memory.ConfigResult":         "MemoryConfigResult",
	"yishan/apps/cli/internal/memory/extract.ClaudeParams": "MemoryExtractClaudeParams",
	"yishan/apps/cli/internal/memory.ListParams":           "MemoryListParams",
	"yishan/apps/cli/internal/memory.EntryParams":          "MemoryEntryParams",
	"yishan/apps/cli/internal/memory.SaveParams":           "MemorySaveParams",
	"yishan/apps/cli/internal/memory.SupersedeParams":      "MemorySupersedeParams",
	"yishan/apps/cli/internal/memory.DeleteParams":         "MemoryDeleteParams",
	"yishan/apps/cli/internal/memory.SearchParams":         "MemorySearchParams",
	"yishan/apps/cli/internal/memory.RenderParams":         "MemoryRenderParams",
	"yishan/apps/cli/internal/memory.RenderResult":         "MemoryRenderResult",
	"yishan/apps/cli/internal/memory.HistoryParams":        "MemoryHistoryParams",
	"yishan/apps/cli/internal/memory.UndoParams":           "MemoryUndoParams",
	"yishan/apps/cli/internal/memory.UndoResult":           "MemoryUndoResult",
	"yishan/apps/cli/internal/memory.ReconcileResult":      "MemoryReconcileResult",
	"yishan/apps/cli/internal/memory.EntryView":            "MemoryEntryView",
	"yishan/apps/cli/internal/memory.ChangeView":           "MemoryChangeView",
	"yishan/apps/cli/internal/memory/index.SearchResult":   "MemorySearchResult",
	// clitools: the mutation result renamed to drop the CLITool prefix keeps its TS name.
	"yishan/apps/cli/internal/clitools.MutationResult": "CLIToolMutationResult",
	// daemon: the ping result renamed to drop the Daemon prefix keeps its TS name.
	"yishan/apps/cli/internal/daemon/app.PingResult": "DaemonPingResult",
}

// goKey is the key of t in tsNames.
func goKey(t reflect.Type) string {
	return t.PkgPath() + "." + t.Name()
}

// assignNames gives every discovered struct a TS name: its entry in tsNames, or
// the Go type name. Two types with the same name are an error that names both.
func (g *generator) assignNames() error {
	byName := map[string]reflect.Type{}
	for _, t := range g.structs {
		name, ok := tsNames[goKey(t)]
		if !ok {
			name = baseName(t)
		}
		if reservedNames[name] {
			return fmt.Errorf("type %s: the name %q is reserved", goKey(t), name)
		}
		if other, dup := byName[name]; dup {
			return fmt.Errorf(
				"types %s and %s both map to the TS name %s: pick a name for one in tsNames (naming.go)",
				goKey(other), goKey(t), name,
			)
		}
		byName[name] = t
		g.names[t] = name
	}
	return nil
}

// baseName is the Go type name with an upper-case first letter, because an
// unexported Go type (gitChange) can still be part of the wire shape.
func baseName(t reflect.Type) string {
	name := t.Name()
	return strings.ToUpper(name[:1]) + name[1:]
}

// sortedStructs lists the discovered structs ordered by TS name.
func (g *generator) sortedStructs() []reflect.Type {
	list := append([]reflect.Type(nil), g.structs...)
	sort.Slice(list, func(i, j int) bool { return g.names[list[i]] < g.names[list[j]] })
	return list
}
