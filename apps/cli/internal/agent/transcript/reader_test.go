package transcript

import (
	"testing"
	"time"
)

func TestDayBoundsMs_startAndEnd(t *testing.T) {
	date := time.Date(2026, 6, 18, 0, 0, 0, 0, time.UTC)
	start, end := dayBoundsMs(date)
	startTime := time.UnixMilli(start).UTC()
	endTime := time.UnixMilli(end).UTC()

	if startTime.Hour() != 0 || startTime.Minute() != 0 || startTime.Second() != 0 {
		t.Errorf("start should be midnight UTC, got %v", startTime)
	}
	if endTime.Hour() != 23 || endTime.Minute() != 59 || endTime.Second() != 59 {
		t.Errorf("end should be 23:59:59 UTC, got %v", endTime)
	}
	if startTime.Day() != 18 || endTime.Day() != 18 {
		t.Errorf("both bounds should be day 18, got %v and %v", startTime, endTime)
	}
}

func TestDayBoundsMs_startBeforeEnd(t *testing.T) {
	start, end := dayBoundsMs(time.Now())
	if start >= end {
		t.Errorf("start should be before end: %d >= %d", start, end)
	}
}

func TestIsSummarizeJobSession_realSession(t *testing.T) {
	session := &Session{
		Messages: []Message{
			{Role: "user", Content: "Fix the keyboard shortcut ordering bug"},
			{Role: "assistant", Content: "Let me look at the code..."},
		},
	}
	if isSummarizeJobSession(session) {
		t.Error("real user session should not be identified as summarize job")
	}
}

func TestIsSummarizeJobSession_summarizeJob(t *testing.T) {
	session := &Session{
		Messages: []Message{
			{
				Role: "user",
				Content: "Summarize the following AI coding conversation for a developer's project memory file. " +
					"Extract only technical decisions...",
			},
			{Role: "assistant", Content: `{"decisions":["used Immer for state"]}`},
		},
	}
	if !isSummarizeJobSession(session) {
		t.Error("summarize job session should be identified as such")
	}
}

func TestIsSummarizeJobSession_summarizeJobQuoteEscaped(t *testing.T) {
	// The daemon passes the prompt as a JSON arg causing opencode to store it
	// with a leading escaped quote in the SQLite text field.
	session := &Session{
		Messages: []Message{
			{
				Role: "user",
				Content: `"Summarize the following AI coding conversation for a developer's project memory file. ` +
					`Extract only technical decisions..."`,
			},
			{Role: "assistant", Content: `{"decisions":["used Immer for state"]}`},
		},
	}
	if !isSummarizeJobSession(session) {
		t.Error("quote-escaped summarize job session should be identified as such")
	}
}

func TestIsSummarizeJobSession_emptySession(t *testing.T) {
	session := &Session{}
	if isSummarizeJobSession(session) {
		t.Error("empty session should not be identified as summarize job")
	}
}

func TestIsSummarizeJobSession_assistantOnly(t *testing.T) {
	session := &Session{
		Messages: []Message{
			{Role: "assistant", Content: "Summarize the following AI coding conversation..."},
		},
	}
	if isSummarizeJobSession(session) {
		t.Error("should not match if only assistant message has the prefix (no user message)")
	}
}
