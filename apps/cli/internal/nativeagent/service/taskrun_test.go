package service

import (
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/workspace"
)

func taskRunPlan(prompt string) workspace.CreatePlan {
	return workspace.CreatePlan{
		LocalCreate: &workspace.CreateRequest{TaskRun: &workspace.TaskRunConfig{Prompt: prompt}},
	}
}

// fauxTaskModel registers a scripted model, so a task run's prompt is
// accepted without any credential from the environment, and returns its
// "provider/id".
func fauxTaskModel(t *testing.T, f *fixture) string {
	t.Helper()
	faux := ai.NewFauxProvider(ai.FauxConfig{ProviderID: "fauxtask", Model: "m"})
	faux.SetResponses([]ai.FauxResponseStep{ai.FauxStaticStep(ai.FauxResponse{
		Content: []ai.FauxContentBlock{ai.FauxText("on it")}, StopReason: "stop",
	})})
	if err := f.service.deps.Agent.Providers().Runtime().RegisterNativeProvider(faux.Provider()); err != nil {
		t.Fatal(err)
	}
	return "fauxtask/m"
}

func TestAfterCreateRunsNothingWithoutATaskRun(t *testing.T) {
	f := newFixture(t)
	if result := f.service.AfterCreate(workspace.CreatePlan{}, workspace.Workspace{ID: "w1"}); result.Status != "" {
		t.Fatalf("result = %+v", result)
	}
}

func TestAfterCreateStartsANamedSessionInTheNewWorkspace(t *testing.T) {
	f := newFixture(t)
	plan := taskRunPlan("fix the build")
	plan.LocalCreate.TaskRun.Model = fauxTaskModel(t, f)
	result := f.service.AfterCreate(plan, workspace.Workspace{ID: "w1", Path: f.cwd})
	if result.Status != "started" || result.SessionID == "" || result.Title != "Task: fix the build" {
		t.Fatalf("result = %+v", result)
	}
	active, err := f.service.ListActive(t.Context())
	if err != nil || len(active.Sessions) != 1 || active.Sessions[0].WorkspaceID != "w1" ||
		active.Sessions[0].TabID != result.SessionID {
		t.Fatalf("active = %+v, %v", active, err)
	}
	state, err := f.service.GetState(t.Context(), AgentSessionRef{SessionID: result.SessionID})
	if err != nil || state.Name != result.Title {
		t.Fatalf("state = %+v, %v", state, err)
	}
	unknown := f.service.AfterCreate(taskRunPlan("x"), workspace.Workspace{ID: "gone", Path: f.cwd})
	if unknown.Status != "failed" {
		t.Fatalf("unknown workspace = %+v", unknown)
	}
}

func TestTaskRunTitleShortensThePrompt(t *testing.T) {
	if got := taskRunTitle("  fix it "); got != "Task: fix it" {
		t.Fatalf("title = %q", got)
	}
	if got := taskRunTitle(""); got != "Task Run" {
		t.Fatalf("empty title = %q", got)
	}
	long := strings.Repeat("改", 50)
	if got := taskRunTitle(long); got != "Task: "+strings.Repeat("改", 40)+"…" {
		t.Fatalf("long title = %q", got)
	}
}
