package transcript

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestReadClaudeTranscriptForDateRange_filtersOutOfRange(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "session1.jsonl")

	targetDate := time.Date(2026, 6, 18, 0, 0, 0, 0, time.UTC)
	start, end := dayBoundsMs(targetDate)
	startTime := time.UnixMilli(start).UTC()
	endTime := time.UnixMilli(end).UTC()

	// One message in range, one out of range (day before, day after).
	lines := []string{
		fmt.Sprintf(`{"role":"user","content":"in range","timestamp":"%s"}`,
			time.Date(2026, 6, 18, 12, 0, 0, 0, time.UTC).Format(time.RFC3339Nano)),
		fmt.Sprintf(`{"role":"user","content":"too early","timestamp":"%s"}`,
			time.Date(2026, 6, 17, 23, 59, 0, 0, time.UTC).Format(time.RFC3339Nano)),
		fmt.Sprintf(`{"role":"user","content":"too late","timestamp":"%s"}`,
			time.Date(2026, 6, 19, 0, 1, 0, 0, time.UTC).Format(time.RFC3339Nano)),
	}
	content := ""
	for _, l := range lines {
		content += l + "\n"
	}
	if err := os.WriteFile(file, []byte(content), 0o644); err != nil {
		t.Fatalf("write test file: %v", err)
	}

	result, err := readClaudeTranscriptForDateRange(file, startTime, endTime)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(result.Messages) != 1 {
		t.Fatalf("expected 1 message in range, got %d: %v", len(result.Messages), result.Messages)
	}
	if result.Messages[0].Content != "in range" {
		t.Errorf("unexpected message content: %q", result.Messages[0].Content)
	}
}

func TestReadClaudeTranscriptForDateRange_emptyFile(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "empty.jsonl")
	if err := os.WriteFile(file, []byte(""), 0o644); err != nil {
		t.Fatalf("write test file: %v", err)
	}
	result, err := readClaudeTranscriptForDateRange(file, time.Now().Add(-time.Hour), time.Now())
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(result.Messages) != 0 {
		t.Errorf("expected 0 messages for empty file, got %d", len(result.Messages))
	}
}
