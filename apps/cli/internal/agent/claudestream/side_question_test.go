package claudestream

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

const askSideQuestion = `{"dir":"send","msg":{"type":"control_request","request_id":"s1",` +
	`"request":{"subtype":"side_question"}}}`

// sideQuestionFixture answers one side question with the given lines.
func sideQuestionFixture(t *testing.T, lines ...string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "side_question.jsonl")
	content := strings.Join(append([]string{askSideQuestion}, lines...), "\n")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func sideReply(response string) string {
	return `{"dir":"recv","msg":{"type":"control_response","response":` + response + `}}`
}

// waitFor waits until the session delivered an event that matches.
func (r *recorder) waitFor(t *testing.T, matches func(conversation.Event) bool) {
	t.Helper()
	deadline := time.After(5 * time.Second)
	for {
		for _, event := range r.snapshot() {
			if matches(event) {
				return
			}
		}
		select {
		case <-r.signal:
		case <-deadline:
			t.Fatalf("event did not arrive; events %q", eventKinds(r.snapshot()))
		}
	}
}

func TestSession_SideQuestionDuringARunningTurn(t *testing.T) {
	session, rec, _ := openFake(t, fakeSetup{fixture: "side_question"})
	if _, err := session.Prompt(context.Background(), "remember PELICAN, then sleep", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitFor(t, func(event conversation.Event) bool {
		end, ok := event.(conversation.EventMessageEnd)
		return ok && end.Message.Role == conversation.RoleAssistant
	})
	answer, err := session.SideQuestion(context.Background(), "What is the code word?", nil)
	if err != nil || answer != "PELICAN" {
		t.Fatalf("answer = %q, %v", answer, err)
	}
	if !session.State().IsStreaming {
		t.Fatal("the side question ended the running turn")
	}
	history := []SideExchange{{Question: "What is the code word?", Response: "PELICAN"}}
	answer, err = session.SideQuestion(context.Background(), "Spell it backwards.", history)
	if err != nil || answer != "NACILEP" {
		t.Fatalf("follow-up = %q, %v", answer, err)
	}
	for _, event := range rec.waitSettled(t, 1) {
		end, ok := event.(conversation.EventMessageEnd)
		if !ok {
			continue
		}
		for _, block := range end.Message.Content {
			if strings.Contains(block.Text, "NACILEP") || strings.Contains(block.Text, "backwards") {
				t.Fatalf("the conversation holds a side question: %+v", end.Message)
			}
		}
	}
	if stats := session.Stats(); stats.UserMessages != 1 {
		t.Fatalf("user messages = %d, want 1", stats.UserMessages)
	}
}

func TestSession_SideQuestionRefusals(t *testing.T) {
	tests := []struct {
		name, reply string
		want        error
		message     string
	}{
		{"old claude", `{"subtype":"error","request_id":"s1","error_code":"unsupported_request",` +
			`"error":"Unsupported control request subtype: side_question"}`, ErrSideQuestionUnsupported, ""},
		{"cancelled by claude", `{"subtype":"error","request_id":"s1","error_code":"side_question_cancelled",` +
			`"error":"Side question cancelled"}`, context.Canceled, ""},
		{"no answer", `{"subtype":"success","request_id":"s1","response":{"synthetic":true,` +
			`"response":"(The model tried to call Read)"}}`, ErrNoSideAnswer, "tried to call Read"},
		{"empty answer", `{"subtype":"success","request_id":"s1","response":{"response":""}}`, ErrNoSideAnswer, ""},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			session, _, _ := openFake(t, fakeSetup{fixturePath: sideQuestionFixture(t, sideReply(test.reply))})
			answer, err := session.SideQuestion(context.Background(), "why?", nil)
			if answer != "" || !errors.Is(err, test.want) || !strings.Contains(err.Error(), test.message) {
				t.Fatalf("answer = %q, %v; want %v", answer, err, test.want)
			}
		})
	}
}

func TestSession_SideQuestionCancelReachesClaude(t *testing.T) {
	answers := filepath.Join(t.TempDir(), "answers")
	session, _, _ := openFake(t, fakeSetup{fixturePath: sideQuestionFixture(t), answers: answers})
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	if _, err := session.SideQuestion(ctx, "why?", nil); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("err = %v, want the deadline", err)
	}
	for deadline := time.Now().Add(5 * time.Second); ; time.Sleep(5 * time.Millisecond) {
		written, _ := os.ReadFile(answers)
		if strings.Contains(string(written), `"type":"control_cancel_request"`) {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("claude was not told to stop; it got %q", written)
		}
	}
}

func TestSession_SideQuestionStartsAndKeepsTheProcess(t *testing.T) {
	reply := sideReply(`{"subtype":"success","request_id":"s1","response":{"response":"yes"}}`)
	session, _, _ := openFake(t, fakeSetup{fixturePath: sideQuestionFixture(t, reply)})
	reapNow(t, session)
	if answer, err := session.SideQuestion(context.Background(), "still there?", nil); err != nil || answer != "yes" {
		t.Fatalf("answer after the idle process ended = %q, %v", answer, err)
	}
	session.mu.Lock()
	proc := session.proc
	session.sideQuestions++
	session.mu.Unlock()
	session.reap(proc)
	session.mu.Lock()
	defer session.mu.Unlock()
	if session.proc != proc {
		t.Fatal("the idle clock ended the process of a running side question")
	}
}

func TestSession_SideQuestionOnAStoppedSession(t *testing.T) {
	session, _, _ := openFake(t, fakeSetup{fixture: "plain_turn"})
	session.Stop()
	if _, err := session.SideQuestion(context.Background(), "why?", nil); !errors.Is(err, ErrSessionClosed) {
		t.Fatalf("err = %v, want %v", err, ErrSessionClosed)
	}
}
