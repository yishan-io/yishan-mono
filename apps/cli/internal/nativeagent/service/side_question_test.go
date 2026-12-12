package service

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"yishan/apps/cli/internal/sidequestion"
)

// useSideQuestionReply makes the fake claude answer side_question with reply,
// the members of its control response after request_id.
func useSideQuestionReply(t *testing.T, f *fixture, reply string) {
	t.Helper()
	const controlCase = `    *'"type":"control_request"'*)`
	sideCase := `    *'"subtype":"side_question"'*)
      id=$(printf '%s' "$line" | sed 's/.*"request_id":"\([^"]*\)".*/\1/')
      printf '{"type":"control_response","response":{"request_id":"%s",` + reply + `}}\n' "$id";;
`
	script := filepath.Join(t.TempDir(), "claude")
	body := strings.Replace(fakeClaudeScript, controlCase, sideCase+controlCase, 1)
	if err := os.WriteFile(script, []byte(body), 0o700); err != nil { //nolint:gosec // test script
		t.Fatal(err)
	}
	f.service.deps.Claude = claudeScriptLauncher(script, "")
}

func TestSideQuestion_ClaudeAnswers(t *testing.T) {
	f := newClaudeFixture(t)
	useSideQuestionReply(t, f, `"subtype":"success","response":{"response":"because","synthetic":false}`)
	snapshot := f.startClaude(t, "c1")
	if slices.Contains(snapshot.Unsupported, sidequestion.MethodAsk) {
		t.Fatalf("unsupported = %q", snapshot.Unsupported)
	}
	if workspaceID, err := f.service.SideQuestionWorkspace("c1"); err != nil || workspaceID != "w1" {
		t.Fatalf("workspace = %q, %v", workspaceID, err)
	}
	answer, err := f.service.AnswerSideQuestion(t.Context(), "c1", "why?", nil)
	if err != nil || answer != "because" {
		t.Fatalf("answer = %q, %v", answer, err)
	}
}

func TestSideQuestion_FailuresNameTheirReason(t *testing.T) {
	f := newClaudeFixture(t)
	useSideQuestionReply(t, f, `"subtype":"error","error":"Unsupported","error_code":"unsupported_request"`)
	f.startClaude(t, "c1")
	if _, err := f.service.AnswerSideQuestion(t.Context(), "c1", "why?", nil); !errors.Is(
		err, sidequestion.ErrUnsupported) {
		t.Fatalf("old claude: err = %v, want %v", err, sidequestion.ErrUnsupported)
	}
	if _, err := f.service.AnswerSideQuestion(t.Context(), "none", "why?", nil); !errors.Is(
		err, sidequestion.ErrInterrupted) {
		t.Fatalf("closed chat: err = %v, want %v", err, sidequestion.ErrInterrupted)
	}
}

func TestSideQuestion_YishanAgentSaysItCannot(t *testing.T) {
	f := newFixture(t)
	if snapshot := f.start(t, "s1"); !slices.Contains(snapshot.Unsupported, sidequestion.MethodAsk) {
		t.Fatalf("unsupported = %q, want %s", snapshot.Unsupported, sidequestion.MethodAsk)
	}
	if _, err := f.service.SideQuestionWorkspace("s1"); reasonOf(t, err) != ReasonUnsupported {
		t.Fatalf("err = %v, want %s", err, ReasonUnsupported)
	}
}
