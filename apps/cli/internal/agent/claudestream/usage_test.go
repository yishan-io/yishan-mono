package claudestream

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// usageFixture is plain_turn followed by a get_usage request answered with response.
func usageFixture(t *testing.T, response string) string {
	t.Helper()
	turn, err := os.ReadFile(filepath.Join("testdata", "plain_turn.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	ask := `{"dir":"send","msg":{"type":"control_request","request_id":"u1","request":{"subtype":"get_usage"}}}`
	answer := `{"dir":"recv","msg":{"type":"control_response","response":` + response + `}}`
	path := filepath.Join(t.TempDir(), "usage.jsonl")
	lines := strings.Join([]string{strings.TrimSpace(string(turn)), ask, answer}, "\n")
	if err := os.WriteFile(path, []byte(lines), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

// runTurn runs one turn and returns the session TurnEnded was told about.
func runTurn(t *testing.T, usageResponse string) *Session {
	t.Helper()
	ended := make(chan *Session, 4)
	session, rec, _ := openFake(t, fakeSetup{
		fixturePath: usageFixture(t, usageResponse), turnEnded: func(s *Session) { ended <- s },
	})
	if len(ended) != 0 {
		t.Fatal("told of a turn before any prompt")
	}
	if _, err := session.Prompt(context.Background(), "hello", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitSettled(t, 1)
	select {
	case got := <-ended:
		return got
	case <-time.After(5 * time.Second):
		t.Fatal("not told that the turn ended")
		return nil
	}
}

func TestSession_AccountUsageAfterATurn(t *testing.T) {
	session := runTurn(t, `{"subtype":"success","request_id":"u1","response":{"rate_limits_available":true}}`)
	answer, err := session.AccountUsage(context.Background())
	if err != nil || string(answer) != `{"rate_limits_available":true}` {
		t.Fatalf("answer = %s, %v", answer, err)
	}
}

func TestSession_AccountUsageUnsupportedLeavesTheChatUsable(t *testing.T) {
	session := runTurn(t, `{"subtype":"error","request_id":"u1","error":"Unsupported control request subtype"}`)
	if answer, err := session.AccountUsage(context.Background()); err == nil {
		t.Fatalf("answer = %s, want an error", answer)
	}
	if _, err := session.Prompt(context.Background(), "again", nil); err != nil {
		t.Fatalf("prompt after a refused usage request: %v", err)
	}
}

func TestSession_AccountUsageStartsNoProcess(t *testing.T) {
	session, _, _ := openFake(t, fakeSetup{fixture: "plain_turn"})
	session.Stop()
	if _, err := session.AccountUsage(context.Background()); !errors.Is(err, errProcessExited) {
		t.Fatalf("err = %v, want %v", err, errProcessExited)
	}
}
