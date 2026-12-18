package claudestream

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/ui"
	"yishan/apps/cli/internal/sandbox"
)

type recorder struct {
	mu     sync.Mutex
	events []conversation.Event
	signal chan struct{}
}

func newRecorder() *recorder { return &recorder{signal: make(chan struct{}, 64)} }

func (r *recorder) add(event conversation.Event) {
	r.mu.Lock()
	r.events = append(r.events, event)
	r.mu.Unlock()
	select {
	case r.signal <- struct{}{}:
	default:
	}
}

func (r *recorder) snapshot() []conversation.Event {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]conversation.Event(nil), r.events...)
}

// waitSettled waits until n runs settled.
func (r *recorder) waitSettled(t *testing.T, n int) []conversation.Event {
	t.Helper()
	deadline := time.After(5 * time.Second)
	for {
		r.mu.Lock()
		count := 0
		for _, event := range r.events {
			if _, ok := event.(conversation.EventAgentSettled); ok {
				count++
			}
		}
		events := append([]conversation.Event(nil), r.events...)
		r.mu.Unlock()
		if count >= n {
			return events
		}
		select {
		case <-r.signal:
		case <-deadline:
			t.Fatalf("%d runs did not settle; events %q", n, eventKinds(events))
		}
	}
}

type fakeSetup struct {
	fixture string
	// fixturePath replaces fixture with a file outside testdata.
	fixturePath string
	ui          ui.Port
	// answers gets the control responses the session wrote.
	answers    string
	transcript string // returned by Options.Transcript
	crash      bool
	turnEnded  func(*Session)
	readOnly   bool
	// prepare is Options.Prepare; the binary it gets is the fake.
	prepare func(ctx context.Context, binary string, args []string) (sandbox.Command, error)
	// promptSuggestions is Options.PromptSuggestions.
	promptSuggestions func() bool
}

func openFake(t *testing.T, setup fakeSetup) (*Session, *recorder, string) {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	fixture, err := filepath.Abs(filepath.Join("testdata", setup.fixture+".jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	if setup.fixturePath != "" {
		fixture = setup.fixturePath
	}
	argsFile := filepath.Join(t.TempDir(), "args")
	env := append(os.Environ(), fakeFixtureEnv+"="+fixture, fakeArgsEnv+"="+argsFile, "CLAUDECODE=1")
	if setup.crash {
		env = append(env, fakeCrashEnv+"=1")
	}
	if setup.answers != "" {
		env = append(env, fakeAnswersEnv+"="+setup.answers)
	}
	session, err := Open(context.Background(), Options{
		SessionID: "00000000-0000-4000-8000-000000000001", CWD: t.TempDir(), Binary: exe, Env: env,
		Transcript: func() (string, error) { return setup.transcript, nil }, UI: setup.ui,
		TurnEnded: setup.turnEnded, Prepare: setup.prepare, ReadOnly: setup.readOnly,
		PromptSuggestions: setup.promptSuggestions,
	})
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { session.Stop() })
	rec := newRecorder()
	session.Subscribe(rec.add)
	return session, rec, argsFile
}

func TestSession_promptStreamsATurn(t *testing.T) {
	session, rec, argsFile := openFake(t, fakeSetup{fixture: "tool_call"})
	disposition, err := session.Prompt(context.Background(), "read notes", nil)
	if err != nil || disposition != "started" {
		t.Fatalf("prompt = %q, %v", disposition, err)
	}
	events := rec.waitSettled(t, 1)
	kinds := eventKinds(events)
	if kinds[0] != "message_start user" || kinds[1] != "message_end user" {
		t.Fatalf("first events %q, want the user's prompt", kinds[:2])
	}
	if !strings.Contains(strings.Join(kinds, ","), "tool_end Read") {
		t.Fatalf("events %q have no Read result", kinds)
	}
	args, _ := os.ReadFile(argsFile)
	if !strings.Contains(string(args), "--session-id 00000000-0000-4000-8000-000000000001") ||
		!strings.Contains(string(args), "--permission-prompt-tool stdio") {
		t.Fatalf("args = %s", args)
	}
	if session.State().IsStreaming || session.State().Model == "" {
		t.Fatalf("state = %+v", session.State())
	}
}

func TestSession_resumesWhenTranscriptExists(t *testing.T) {
	_, _, argsFile := openFake(t, fakeSetup{fixture: "resume", transcript: "/somewhere/session.jsonl"})
	args, _ := os.ReadFile(argsFile)
	if !strings.Contains(string(args), "--resume 00000000-0000-4000-8000-000000000001") {
		t.Fatalf("args = %s", args)
	}
}

func TestSession_abortInterruptsAndTakesTheNextPrompt(t *testing.T) {
	session, rec, _ := openFake(t, fakeSetup{fixture: "interrupt"})
	if _, err := session.Prompt(context.Background(), "count", nil); err != nil {
		t.Fatal(err)
	}
	waitFor(t, func() bool { return session.State().IsStreaming })
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := session.Abort(ctx); err != nil {
		t.Fatalf("abort: %v", err)
	}
	events := rec.waitSettled(t, 1)
	if settled := events[len(events)-1].(conversation.EventAgentSettled); !settled.Aborted {
		t.Fatalf("settled = %+v, want aborted", settled)
	}
	if _, err := session.Prompt(context.Background(), "after", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 2)
}

func TestSession_crashEndsTheTurnAndRespawns(t *testing.T) {
	session, rec, _ := openFake(t, fakeSetup{fixture: "plain_turn", crash: true})
	if _, err := session.Prompt(context.Background(), "hi", nil); err != nil {
		t.Fatal(err)
	}
	events := rec.waitSettled(t, 1)
	var failed bool
	for _, event := range events {
		if end, ok := event.(conversation.EventMessageEnd); ok && strings.Contains(end.Message.ErrorMessage, "boom") {
			failed = true
		}
	}
	if !failed {
		t.Fatalf("events %q carry no crash error", eventKinds(events))
	}
	waitFor(t, func() bool {
		session.mu.Lock()
		defer session.mu.Unlock()
		return session.proc == nil
	})
	if _, err := session.Prompt(context.Background(), "again", nil); err != nil {
		t.Fatalf("prompt after crash: %v", err)
	}
}

func TestSession_stopEndsTheProcess(t *testing.T) {
	session, _, _ := openFake(t, fakeSetup{fixture: "plain_turn"})
	session.mu.Lock()
	proc := session.proc
	session.mu.Unlock()
	if forced := session.Stop(); forced {
		t.Fatal("stop had to kill an idle process")
	}
	select {
	case <-proc.done:
	default:
		t.Fatal("process still running after stop")
	}
	if proc.cmd.ProcessState == nil {
		t.Fatal("process was not waited for")
	}
	if _, err := session.Prompt(context.Background(), "late", nil); !errors.Is(err, ErrSessionClosed) {
		t.Fatalf("prompt after stop: %v", err)
	}
}

func TestSession_idleReapEndsProcessAndPromptRespawns(t *testing.T) {
	session, rec, _ := openFake(t, fakeSetup{fixture: "plain_turn"})
	session.mu.Lock()
	first := session.proc
	session.opts.IdleTimeout = 10 * time.Millisecond
	session.startIdleLocked()
	session.mu.Unlock()
	<-first.done
	if _, err := session.Prompt(context.Background(), "hi", nil); err != nil {
		t.Fatalf("prompt after reap: %v", err)
	}
	rec.waitSettled(t, 1)
}

func TestSessionEnv_marksYishanHost(t *testing.T) {
	env := sessionEnv([]string{"CLAUDECODE=1", "PATH=/bin"})
	joined := strings.Join(env, "\n")
	if strings.Contains(joined, "CLAUDECODE=") || !strings.Contains(joined, "CLAUDE_CODE_ENTRYPOINT=sdk-yishan") {
		t.Fatalf("env = %q", env)
	}
}

func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for !cond() {
		if time.Now().After(deadline) {
			t.Fatal("condition not met")
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestSession_compactWaitsForTheSummary(t *testing.T) {
	session, rec, _ := openFake(t, fakeSetup{fixture: "compact"})
	if _, err := session.Prompt(context.Background(), "ready", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	result, err := session.Compact(ctx, "")
	if err != nil || result.TokensBefore != 21533 || result.Summary == "" {
		t.Fatalf("compact = %+v, %v", result, err)
	}
	waitFor(t, func() bool { return !session.State().IsStreaming && !session.translatorBusy() })
	rec.mu.Lock()
	kinds := eventKinds(rec.events)
	rec.mu.Unlock()
	if n := len(kinds); n < 2 || kinds[n-2] != "compaction_start manual" || kinds[n-1] != "compaction_end manual" {
		t.Fatalf("events %q", kinds)
	}
}

func (s *Session) translatorBusy() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.translator.Busy()
}
