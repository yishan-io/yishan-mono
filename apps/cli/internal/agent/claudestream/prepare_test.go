package claudestream

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"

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
