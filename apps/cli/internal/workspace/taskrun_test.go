package workspace

import (
	"strings"
	"testing"
)

func TestTaskRunTitleShortensThePrompt(t *testing.T) {
	if got := TaskRunTitle("  fix it "); got != "Task: fix it" {
		t.Fatalf("title = %q", got)
	}
	if got := TaskRunTitle(""); got != "Task Run" {
		t.Fatalf("empty title = %q", got)
	}
	long := strings.Repeat("改", 50)
	if got := TaskRunTitle(long); got != "Task: "+strings.Repeat("改", 40)+"…" {
		t.Fatalf("long title = %q", got)
	}
}
