package delegation

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/ai"

	"yishan/apps/cli/internal/nativeagent/role"
)

func waitResult(t *testing.T, handle *Handle) Result {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	result := handle.Wait(ctx)
	if ctx.Err() != nil {
		t.Fatal("the run did not end in time")
	}
	return result
}

func TestRunner_CompletesWithTheChildsFinalReply(t *testing.T) {
	f := newAgentFixture(t)
	parent := f.parent(t, f.fauxModel(t, callTool("ls", map[string]any{}), reply("found it")))
	runner, changes := f.runner(t, roleSet{"explore": testRole("explore", role.AccessRead)}, nil)

	handle, err := runner.Start(request(parent, "explore"))
	mustNoErr(t, err)
	result := waitResult(t, handle)

	if result.Status != StatusCompleted || result.Text != "found it" || result.Summary != "found it" {
		t.Fatalf("result = %+v", result)
	}
	if result.Usage == nil || result.Usage.TotalTokens <= 0 {
		t.Fatalf("usage = %+v, want the child's tokens", result.Usage)
	}
	if got := changes.statuses(); !slices.Equal(got, []Status{StatusRunning, StatusCompleted}) {
		t.Fatalf("changes = %v", got)
	}
	if runner.Running(handle.RunID()) {
		t.Fatal("the run is still running")
	}
	runs, err := Runs(t.Context(), parent, runner.Running)
	mustNoErr(t, err)
	if len(runs) != 1 || runs[0].Status != StatusCompleted || runs[0].ChildSessionID != handle.ChildSessionID() {
		t.Fatalf("recorded runs = %+v", runs)
	}
}

func TestRunner_ProviderErrorFailsTheRun(t *testing.T) {
	f := newAgentFixture(t)
	failing := ai.FauxStaticStep(ai.FauxResponse{StopReason: "error", ErrorMessage: "the request was rejected"})
	parent := f.parent(t, f.fauxModel(t, failing))
	runner, _ := f.runner(t, roleSet{"explore": testRole("explore", role.AccessRead)}, nil)

	handle, err := runner.Start(request(parent, "explore"))
	mustNoErr(t, err)
	if result := waitResult(t, handle); result.Status != StatusFailed || result.Text != "the request was rejected" {
		t.Fatalf("result = %+v", result)
	}
}

func TestRunner_StopCancelsAWorkingRun(t *testing.T) {
	f := newAgentFixture(t)
	started := make(chan struct{})
	parent := f.parent(t, f.fauxModel(t, hang(started)))
	runner, _ := f.runner(t, roleSet{"explore": testRole("explore", role.AccessRead)}, nil)

	handle, err := runner.Start(request(parent, "explore"))
	mustNoErr(t, err)
	waitDone(t, started)
	result, err := runner.Stop(handle.RunID(), CauseUser)
	mustNoErr(t, err)
	if result.Status != StatusCancelled || (result.Cause != CauseUser && result.Cause != CauseForced) {
		t.Fatalf("result = %+v", result)
	}
	if _, err := runner.Stop(handle.RunID(), CauseUser); !errors.Is(err, ErrRunNotFound) {
		t.Fatalf("second Stop = %v, want ErrRunNotFound", err)
	}
}

func TestRunner_ParentAbortStopsAForegroundRun(t *testing.T) {
	f := newAgentFixture(t)
	started := make(chan struct{})
	parent := f.parent(t, f.fauxModel(t, hang(started)))
	runner, _ := f.runner(t, roleSet{"explore": testRole("explore", role.AccessRead)}, nil)

	handle, err := runner.Start(request(parent, "explore"))
	mustNoErr(t, err)
	waitDone(t, started)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if result := handle.Wait(ctx); result.Status != StatusCancelled {
		t.Fatalf("result = %+v", result)
	} else if result.Cause != CauseParentAborted && result.Cause != CauseForced {
		t.Fatalf("cause = %s", result.Cause)
	}
}

func TestRunner_RunPastItsTurnsFails(t *testing.T) {
	f := newAgentFixture(t)
	parent := f.parent(t, f.fauxModel(t, callTool("ls", map[string]any{}), callTool("ls", map[string]any{})))
	limited := testRole("explore", role.AccessRead)
	limited.MaxTurns = 1
	runner, _ := f.runner(t, roleSet{"explore": limited}, nil)

	handle, err := runner.Start(request(parent, "explore"))
	mustNoErr(t, err)
	result := waitResult(t, handle)
	want := "The subagent reached its limit of 1 turns."
	if result.Status != StatusFailed || result.Cause != CauseTimeout || result.Text != want {
		t.Fatalf("result = %+v", result)
	}
}

func TestRunner_QueuedRunStopsWithoutOpeningAChild(t *testing.T) {
	f := newAgentFixture(t)
	parent := f.parent(t, f.fauxModel(t))
	scheduler := NewScheduler(DefaultReadLimit)
	busy := scheduler.Request(role.AccessWrite, parent.State().CWD)
	defer busy.Release()
	runner, changes := f.runner(t, roleSet{"builder": testRole("builder", role.AccessWrite)}, scheduler)

	handle, err := runner.Start(request(parent, "builder"))
	mustNoErr(t, err)
	deadline := time.Now().Add(5 * time.Second)
	for len(changes.statuses()) == 0 && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	result, err := runner.Stop(handle.RunID(), CauseUser)
	mustNoErr(t, err)
	if result.Status != StatusCancelled || result.Cause != CauseUser {
		t.Fatalf("result = %+v", result)
	}
	if got := changes.statuses(); !slices.Equal(got, []Status{StatusQueued, StatusCancelled}) {
		t.Fatalf("changes = %v", got)
	}
}

func TestRunner_StartRefusesWhatItCannotRun(t *testing.T) {
	f := newAgentFixture(t)
	parent := f.parent(t, f.fauxModel(t))
	fork := testRole("forked", role.AccessRead)
	fork.Context = role.ContextFork
	runner, _ := f.runner(t, roleSet{"forked": fork, "explore": testRole("explore", role.AccessRead)}, nil)

	if _, err := runner.Start(request(parent, "missing")); !errors.Is(err, role.ErrNotFound) {
		t.Fatalf("unknown role = %v", err)
	}
	if _, err := runner.Start(request(parent, "forked")); !errors.Is(err, ErrForkUnsupported) {
		t.Fatalf("fork role = %v", err)
	}
	runner.Shutdown()
	if _, err := runner.Start(request(parent, "explore")); !errors.Is(err, ErrClosed) {
		t.Fatalf("after Shutdown = %v", err)
	}
	if runs, err := Runs(t.Context(), parent, nil); err != nil || len(runs) != 0 {
		t.Fatalf("refused runs were recorded: %+v, %v", runs, err)
	}
}
