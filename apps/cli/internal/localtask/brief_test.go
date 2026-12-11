package localtask

import (
	"strings"
	"testing"
)

func TestFormatBrief(t *testing.T) {
	project := "p1"
	got := FormatBrief(Task{
		ID: "t1", Title: "Fix login", ProjectID: &project, CreatedAt: "c", UpdatedAt: "u",
		Status: StatusNew, Priority: PriorityHigh, Tags: []string{"a", "b"}, Description: "Body",
	})
	want := "# Fix login\n\n**ID:** t1\n**Project:** p1\n**Created:** c\n**Updated:** u\n**Status:** new\n" +
		"**Priority:** high\n**Tags:** a, b\n\n## Description\n\nBody\n"
	if got != want {
		t.Fatalf("FormatBrief =\n%q\nwant\n%q", got, want)
	}
	link := "https://linear.app/acme/issue/ENG-1"
	linked := FormatBrief(Task{ID: "t3", Title: "T", ExternalURL: &link})
	if !strings.Contains(linked, "**Tags:** none\n**External link:** "+link+"\n\n## Description") {
		t.Fatalf("linked brief %q missing external link", linked)
	}
	global := FormatBrief(Task{ID: "t2", Title: "T"})
	for _, part := range []string{"**Project:** global", "**Tags:** none", "No description provided."} {
		if !strings.Contains(global, part) {
			t.Fatalf("global brief %q missing %q", global, part)
		}
	}
}
