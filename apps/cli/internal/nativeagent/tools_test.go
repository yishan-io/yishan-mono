package nativeagent

import (
	"context"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/Pi-in-Go/PiG/ai"
	"github.com/Pi-in-Go/PiG/coding/extension"

	"yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/ext/automationtool"
	"yishan/apps/cli/internal/nativeagent/ext/task"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/session"
)

type listedTasks struct {
	task.Backend
	projectID string
}

func (l *listedTasks) List(_ context.Context, req localtask.ListParams) ([]localtask.Task, error) {
	l.projectID = *req.ProjectID
	return []localtask.Task{{ID: "t1", ProjectID: req.ProjectID, Title: "Ship it", Status: localtask.StatusNew}}, nil
}

// The model can call the task tools, scoped to the session's project.
func TestSessionRunsTheTaskToolsInItsScope(t *testing.T) {
	root := t.TempDir()
	t.Setenv("PIG_HOME", filepath.Join(root, "pighome"))
	backend := &listedTasks{}
	agent, err := New(t.Context(), Options{
		AgentDir: filepath.Join(root, "agent"), SessionsRoot: filepath.Join(root, "sessions"),
		UserHome: filepath.Join(root, "home"), Credentials: ai.NewInMemoryCredentialStore(),
		ScopedExtensions: func(sc scope.Scope) []extension.InlineExtension {
			return []extension.InlineExtension{task.Extension(backend, sc)}
		},
	})
	mustNoErr(t, err)
	t.Cleanup(agent.Close)
	f := &fixture{agent: agent, root: root}
	model := f.fauxModel(t, callTool("task_list", map[string]any{"status": "new"}), reply("listed"))
	opened, err := agent.Open(t.Context(), session.OpenOptions{
		SessionID: "s1", CWD: f.workspace(t, "w"), Model: model, Scope: scope.Scope{ProjectID: "p1"},
	})
	mustNoErr(t, err)
	t.Cleanup(func() { opened.Stop() })
	promptAndWait(t, opened, "what is open?")

	page, err := opened.Messages(t.Context(), "", 0)
	mustNoErr(t, err)
	var toolResult string
	for _, message := range page.Messages {
		if message.Role == conversation.RoleToolResult {
			for _, block := range message.Content {
				toolResult += block.Text
			}
		}
	}
	if backend.projectID != "p1" || !strings.Contains(toolResult, "t1 — new — Ship it") {
		t.Fatalf("project %q, tool result %q", backend.projectID, toolResult)
	}
}

func extensionNames(extensions []extension.InlineExtension) []string {
	var names []string
	for _, ext := range extensions {
		if named, ok := ext.(extension.NamedInlineExtension); ok {
			names = append(names, named.Name)
		}
	}
	return names
}

// A session an automation started, or a subagent of one, cannot create automations: it has no automation tools,
// and the guard blocks the `yishan automation` CLI's changes.
func TestScheduledSessionsHaveNoAutomationTools(t *testing.T) {
	var automations automationtool.Backend = (*automation.Service)(nil)
	agent := &Agent{opts: Options{AgentDir: t.TempDir(), Tools: Tools{Automations: automations}}}
	names := extensionNames(agent.scopedExtensions(scope.Scope{ProjectID: "p1"}, nil, false))
	if !slices.Contains(names, "automation") || slices.Contains(names, "automation-guard") {
		t.Fatalf("a user's session has %v", names)
	}
	names = extensionNames(agent.scopedExtensions(scope.Scope{ProjectID: "p1", Scheduled: true}, nil, false))
	if slices.Contains(names, "automation") || !slices.Contains(names, "automation-guard") {
		t.Fatalf("a scheduled session has %v", names)
	}
}
