// Package runagent is the agent_run action of Automations: it runs an
// agent prompt in the primary checkout of the rule's project on this node.
package runagent

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"time"

	"yishan/apps/cli/internal/automation/template"
	"yishan/apps/cli/internal/eventhub"
)

// Kind is the action kind rules name.
const Kind = "agent_run"

// DefaultTimeout bounds a run when its rule sets no timeout.
const DefaultTimeout = 5 * time.Minute

const (
	maxResponseBody = 4096
	maxErrorMessage = 1000

	errorCodeConfig       = "ACTION_CONFIG_INVALID"
	errorCodePathMissing  = "PROJECT_PATH_MISSING"
	errorCodePathNotFound = "PROJECT_PATH_NOT_FOUND"
	errorCodeAgentFailed  = "AGENT_EXECUTION_FAILED"
	errorCodeTimeout      = "AGENT_TIMEOUT"
	errorCodeUnavailable  = "AGENT_UNAVAILABLE"
)

// ErrUnavailable reports an agent that cannot run on this daemon.
var ErrUnavailable = errors.New("the automation's agent is unavailable")

// Config is the action_config of an agent_run rule.
type Config struct {
	AgentKind string  `json:"agentKind"`
	Prompt    string  `json:"prompt"`
	Model     *string `json:"model"`
	Command   *string `json:"command"`
	// TimeoutSeconds bounds each run; zero is DefaultTimeout.
	TimeoutSeconds int `json:"timeoutSeconds"`
}

// Request is one agent prompt a run executes.
type Request struct {
	RunID       string
	Name        string
	ProjectID   string
	ProjectPath string
	AgentKind   string
	Prompt      string
	Model       string
}

// Output is what an agent left after a run: its last reply or output, and
// the session it ran in when the agent keeps one that can be opened.
type Output struct {
	Output    string
	SessionID string
}

// RunFunc runs one agent prompt and stops when ctx ends; the run's timeout
// reaches it as ctx's deadline.
type RunFunc func(ctx context.Context, req Request) (Output, error)

// Deps are the action's dependencies.
type Deps struct {
	// ProjectPath returns the project's primary checkout on this node.
	ProjectPath func(ctx context.Context, projectID string) string
	RunAgent    RunFunc
}

// Action runs agent_run rules.
type Action struct {
	deps Deps
}

// New builds the agent_run action.
func New(deps Deps) *Action {
	return &Action{deps: deps}
}

// Run runs the rule's agent prompt and returns the run's result.
func (a *Action) Run(
	ctx context.Context,
	rule eventhub.Rule,
	run eventhub.Run,
) eventhub.Result {
	var config Config
	if err := json.Unmarshal(rule.ActionConfig, &config); err != nil {
		return failure(errorCodeConfig, "the rule's agent settings cannot be read: "+err.Error())
	}
	config.Prompt = template.Render(config.Prompt, run)
	result := normalize(a.runAgent(ctx, rule, run, config))
	result.AgentKind, result.Prompt = config.AgentKind, config.Prompt
	return result
}

func (a *Action) runAgent(
	ctx context.Context,
	rule eventhub.Rule,
	run eventhub.Run,
	config Config,
) eventhub.Result {
	projectPath := a.deps.ProjectPath(ctx, rule.ProjectID)
	if projectPath == "" {
		return failure(errorCodePathMissing, "the project has no primary checkout on this machine")
	}
	if _, err := os.Stat(projectPath); errors.Is(err, os.ErrNotExist) {
		return failure(errorCodePathNotFound, "the project's primary checkout does not exist")
	}
	timeout := config.timeout()
	runCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	request := Request{
		RunID: run.ID, Name: rule.Name, ProjectID: rule.ProjectID, ProjectPath: projectPath,
		AgentKind: config.AgentKind, Prompt: config.Prompt,
	}
	if config.Model != nil {
		request.Model = *config.Model
	}
	ran, err := a.deps.RunAgent(runCtx, request)
	result := eventhub.Result{Status: eventhub.RunSucceeded, ResponseBody: ran.Output, SessionID: ran.SessionID}
	switch {
	case errors.Is(runCtx.Err(), context.DeadlineExceeded) && ctx.Err() == nil:
		result.Status, result.ErrorCode = eventhub.RunFailed, errorCodeTimeout
		result.ErrorMessage = "the agent ran past the automation's timeout (" + timeout.String() + ")"
	case errors.Is(err, ErrUnavailable):
		result.Status, result.ErrorCode, result.ErrorMessage = eventhub.RunFailed, errorCodeUnavailable, err.Error()
	case err != nil:
		result.Status, result.ErrorCode, result.ErrorMessage = eventhub.RunFailed, errorCodeAgentFailed, err.Error()
	}
	return result
}

// timeout is the configured timeout, or the default when none is set.
func (config Config) timeout() time.Duration {
	if config.TimeoutSeconds <= 0 {
		return DefaultTimeout
	}
	return time.Duration(config.TimeoutSeconds) * time.Second
}

func failure(code string, message string) eventhub.Result {
	return eventhub.Result{Status: eventhub.RunFailed, ErrorCode: code, ErrorMessage: message}
}

func normalize(result eventhub.Result) eventhub.Result {
	result.ResponseBody = truncateUTF16(result.ResponseBody, maxResponseBody)
	result.ErrorMessage = truncateUTF16(result.ErrorMessage, maxErrorMessage)
	return result
}

// truncateUTF16 keeps at most maxCodeUnits UTF-16 code units, the unit the
// desktop and the previous api-service limits count in.
func truncateUTF16(text string, maxCodeUnits int) string {
	normalized := strings.ToValidUTF8(text, "�")
	codeUnits := 0
	for index, character := range normalized {
		width := 1
		if character > 0xFFFF {
			width = 2
		}
		if codeUnits+width > maxCodeUnits {
			return normalized[:index]
		}
		codeUnits += width
	}
	return normalized
}
