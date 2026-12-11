// Package delegation is the delegate action of Automations: it
// creates a workspace (a new worktree) in the rule's project and hands the
// rendered prompt to an agent there.
package delegation

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"

	"yishan/apps/cli/internal/automation/template"
	"yishan/apps/cli/internal/eventhub"
)

// Kind is the action kind rules name.
const Kind = "delegate"

// DefaultSourceBranch is the branch a new workspace starts from when the
// rule names none.
const DefaultSourceBranch = "main"

// createTimeout bounds creating the workspace and starting its agent.
const createTimeout = 10 * time.Minute

const (
	errorCodeConfig      = "ACTION_CONFIG_INVALID"
	errorCodeCreate      = "WORKSPACE_CREATE_FAILED"
	errorCodeTaskRun     = "AGENT_START_FAILED"
	branchPrefix         = "auto/"
	maxBranchSlugRunes   = 40
	startedTaskRunStatus = "started"
)

// Config is the action_config of a delegate rule.
type Config struct {
	AgentKind    string  `json:"agentKind"`
	Prompt       string  `json:"prompt"`
	Model        *string `json:"model"`
	SourceBranch string  `json:"sourceBranch"`
}

// Request is the workspace a run asks for.
type Request struct {
	ProjectID    string
	Name         string
	Branch       string
	SourceBranch string
	AgentKind    string
	Prompt       string
	Model        string
}

// Created is the new workspace and the agent session it started.
type Created struct {
	WorkspaceID   string
	SessionID     string
	TaskRunStatus string
}

// Deps are the action's dependencies.
type Deps struct {
	// Create creates the workspace and waits until it is ready and its
	// agent started.
	Create func(ctx context.Context, req Request) (Created, error)
	Now    func() time.Time
}

// Action runs delegate rules.
type Action struct {
	deps Deps
}

// New builds the delegate action.
func New(deps Deps) *Action {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	return &Action{deps: deps}
}

// Run creates the workspace and starts the agent; the run succeeds once
// the agent has its prompt, and does not wait for the agent to finish.
func (a *Action) Run(
	ctx context.Context,
	rule eventhub.Rule,
	run eventhub.Run,
) eventhub.Result {
	var config Config
	if err := json.Unmarshal(rule.ActionConfig, &config); err != nil {
		return failure(errorCodeConfig, "the rule's delegate settings cannot be read: "+err.Error())
	}
	prompt := template.Render(config.Prompt, run)
	branch := branchName(rule.Name, run.ID)
	request := Request{
		ProjectID: rule.ProjectID, Name: strings.TrimPrefix(branch, branchPrefix), Branch: branch,
		SourceBranch: sourceBranch(config), AgentKind: config.AgentKind, Prompt: prompt,
	}
	if config.Model != nil {
		request.Model = *config.Model
	}
	createCtx, cancel := context.WithTimeout(ctx, createTimeout)
	defer cancel()
	created, err := a.deps.Create(createCtx, request)
	result := eventhub.Result{AgentKind: config.AgentKind, Prompt: prompt}
	if err != nil {
		result.Status, result.ErrorCode, result.ErrorMessage = eventhub.RunFailed, errorCodeCreate, err.Error()
		return result
	}
	result.WorkspaceID, result.SessionID = created.WorkspaceID, created.SessionID
	if created.TaskRunStatus != startedTaskRunStatus {
		result.Status, result.ErrorCode = eventhub.RunFailed, errorCodeTaskRun
		result.ErrorMessage = "the workspace was created, but its agent did not start"
		return result
	}
	result.Status = eventhub.RunSucceeded
	result.ResponseBody = fmt.Sprintf("Created workspace %s from %s and started the agent.", request.Name,
		request.SourceBranch)
	return result
}

func sourceBranch(config Config) string {
	if branch := strings.TrimSpace(config.SourceBranch); branch != "" {
		return branch
	}
	return DefaultSourceBranch
}

var nonSlug = regexp.MustCompile(`[^a-z0-9]+`)

// branchName names the new branch after the rule, with the run's id so
// every run gets its own: auto/<rule-slug>-<8 chars of the run id>.
func branchName(ruleName, runID string) string {
	slug := strings.Trim(nonSlug.ReplaceAllString(strings.ToLower(ruleName), "-"), "-")
	if runes := []rune(slug); len(runes) > maxBranchSlugRunes {
		slug = strings.Trim(string(runes[:maxBranchSlugRunes]), "-")
	}
	if slug == "" {
		slug = "automation"
	}
	suffix := strings.ReplaceAll(runID, "-", "")
	if len(suffix) > 8 {
		suffix = suffix[len(suffix)-8:]
	}
	return branchPrefix + slug + "-" + suffix
}

func failure(code string, message string) eventhub.Result {
	return eventhub.Result{Status: eventhub.RunFailed, ErrorCode: code, ErrorMessage: message}
}
