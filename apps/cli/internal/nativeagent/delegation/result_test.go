package delegation

import (
	"errors"
	"strings"
	"testing"
	"unicode/utf8"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

func assistant(stopReason, text string) *conversation.Message {
	message := &conversation.Message{Role: conversation.RoleAssistant, StopReason: stopReason}
	if text != "" {
		message.Content = []conversation.Block{{Kind: conversation.BlockText, Text: text}}
	}
	return message
}

const (
	noFinalReply = "The subagent ended without a final reply."
	stopped      = "The run was stopped."
)

func TestJudge(t *testing.T) {
	providerError := &conversation.Message{StopReason: "error", ErrorMessage: "bad"}
	cutOff := "The reply was cut off at the output limit:\n\nhalf"
	cases := []struct {
		name   string
		out    outcome
		status Status
		cause  Cause
		text   string
	}{
		{"reply", outcome{final: assistant("stop", " done ")}, StatusCompleted, "", "done"},
		{"no reply", outcome{}, StatusFailed, "", "The subagent ended without replying."},
		{"empty reply", outcome{final: assistant("stop", "")}, StatusFailed, "", noFinalReply},
		{"tool use last", outcome{final: assistant("toolUse", "x")}, StatusFailed, "", noFinalReply},
		{"provider error", outcome{final: providerError}, StatusFailed, "", "bad"},
		{"no error message", outcome{final: assistant("error", "")}, StatusFailed, "", "The model provider failed."},
		{"cut off", outcome{final: assistant("length", "half")}, StatusFailed, "", cutOff},
		{"prompt error", outcome{err: errors.New("no model")}, StatusFailed, "", "no model"},
		{"limit", outcome{stopped: CauseTimeout, limit: "too long"}, StatusFailed, CauseTimeout, "too long"},
		{"stop", outcome{stopped: CauseUser, final: assistant("stop", "x")}, StatusCancelled, CauseUser, stopped},
		{"forced stop", outcome{stopped: CauseParentClosed, forced: true}, StatusCancelled, CauseForced, stopped},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := judge("run", tc.out)
			if got.RunID != "run" || got.Status != tc.status || got.Cause != tc.cause || got.Text != tc.text {
				t.Fatalf("judge = %+v, want %s/%s %q", got, tc.status, tc.cause, tc.text)
			}
		})
	}
}

func TestSummarizeKeepsTheStartAtARuneBoundary(t *testing.T) {
	long := strings.Repeat("好", summaryRunes+10)
	got := summarize(long)
	if utf8.RuneCountInString(got) != summaryRunes+1 || !strings.HasSuffix(got, "…") || !utf8.ValidString(got) {
		t.Fatalf("summarize = %d runes", utf8.RuneCountInString(got))
	}
	if summarize("short") != "short" {
		t.Fatal("a short text changed")
	}
}
