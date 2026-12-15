package claudestream

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/ui"
	"yishan/apps/cli/internal/sandbox"
)

// noticeUI keeps the notices a session shows.
type noticeUI struct{ notices []string }

func (*noticeUI) Ask(context.Context, ...ui.Question) ([]ui.Answer, error) { return nil, nil }

func (n *noticeUI) Notify(message string, _ ui.Level) { n.notices = append(n.notices, message) }

func TestSession_preparesEveryStartAndShowsTheSameNoticeOnce(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	fixture, err := filepath.Abs(filepath.Join("testdata", "tool_call.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	port := &noticeUI{}
	starts := 0
	session, err := Open(t.Context(), Options{
		SessionID: "00000000-0000-4000-8000-000000000001", CWD: t.TempDir(), Binary: "/not/started",
		Env:        append(os.Environ(), fakeFixtureEnv+"="+fixture),
		Transcript: func() (string, error) { return "", nil }, UI: port,
		Prepare: func(_ context.Context, binary string, args []string) (sandbox.Command, error) {
			starts++
			if binary != "/not/started" || !slices.Contains(args, "--session-id") {
				t.Errorf("prepare got %s %v", binary, args)
			}
			return sandbox.Command{Binary: exe, Args: args, Notice: "not recorded"}, nil
		},
	})
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer session.Stop()
	session.reap(session.proc) // as the idle timer does
	session.mu.Lock()
	err = session.ensureProcessLocked(t.Context())
	session.mu.Unlock()
	if starts != 2 || !slices.Equal(port.notices, []string{"not recorded"}) {
		t.Fatalf("%d starts with notices %v (%v), want 2 starts and one notice", starts, port.notices, err)
	}
}

func TestSession_doesNotStartWhenPrepareFails(t *testing.T) {
	broken := errors.New("the write sandbox did not start")
	_, err := Open(t.Context(), Options{
		SessionID: "s", CWD: t.TempDir(), Binary: "/not/started",
		Transcript: func() (string, error) { return "", nil },
		Prepare: func(context.Context, string, []string) (sandbox.Command, error) {
			return sandbox.Command{}, broken
		},
	})
	if !errors.Is(err, broken) {
		t.Fatalf("err = %v, want %v", err, broken)
	}
}

// limitsChange stands in for the user's limits: a start takes the current
// ones, and changing them makes the started command report it.
type limitsChange struct {
	mu      sync.Mutex
	starts  int
	changed bool
}

func (l *limitsChange) prepare(_ context.Context, binary string, args []string) (sandbox.Command, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.starts++
	l.changed = false
	return sandbox.Command{Binary: binary, Args: args, Changed: func(context.Context) bool {
		l.mu.Lock()
		defer l.mu.Unlock()
		return l.changed
	}}, nil
}

func (l *limitsChange) change() { l.mu.Lock(); l.changed = true; l.mu.Unlock() }

func (l *limitsChange) startCount() int { l.mu.Lock(); defer l.mu.Unlock(); return l.starts }

func TestSession_startsAgainForChangedLimitsBeforeTheNextPrompt(t *testing.T) {
	limits := &limitsChange{}
	port := &noticeUI{}
	session, rec, _ := openFake(t, fakeSetup{fixture: "plain_turn", ui: port, prepare: limits.prepare})
	if _, err := session.Prompt(t.Context(), "hi", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	if _, err := session.Prompt(t.Context(), "hi", nil); err != nil { // the queue of the fake starts over
		t.Fatal(err)
	}
	if limits.startCount() != 1 {
		t.Fatalf("%d starts with unchanged limits, want 1", limits.startCount())
	}
	session.Stop()

	limits = &limitsChange{}
	port = &noticeUI{}
	session, rec, _ = openFake(t, fakeSetup{fixture: "plain_turn", ui: port, prepare: limits.prepare})
	if _, err := session.Prompt(t.Context(), "hi", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	limits.change() // the user allowed a folder after the turn
	if _, err := session.Prompt(t.Context(), "try again", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 2)
	if limits.startCount() != 2 || !slices.Equal(port.notices, []string{limitsRestartNotice}) {
		t.Fatalf("%d starts, notices %v; want a second start, told once", limits.startCount(), port.notices)
	}
}

func TestSession_keepsTheProcessOfARunningTurnForChangedLimits(t *testing.T) {
	limits := &limitsChange{}
	session, rec, _ := openFake(t, fakeSetup{fixture: "interrupt", prepare: limits.prepare})
	if _, err := session.Prompt(t.Context(), "count", nil); err != nil {
		t.Fatal(err)
	}
	waitFor(t, func() bool { return session.State().IsStreaming })
	limits.change() // the user allowed a folder during the turn
	session.restartForLimits(t.Context())
	session.mu.Lock()
	running := session.proc != nil
	session.mu.Unlock()
	if !running || limits.startCount() != 1 {
		t.Fatalf("running %v after %d starts; the turn's process must stay", running, limits.startCount())
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	if err := session.Abort(ctx); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	session.restartForLimits(t.Context()) // as the next prompt does
	if limits.startCount() != 1 {
		t.Fatal("restarting ended the process and started one at once; the next prompt starts it")
	}
	session.mu.Lock()
	defer session.mu.Unlock()
	if session.proc != nil {
		t.Fatal("the process with the old limits still runs after the turn")
	}
}
