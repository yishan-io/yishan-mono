package cmd

import "testing"

func TestScheduledJobProjectIDFallsBackToTheFolderWorkspace(t *testing.T) {
	if got := scheduledJobProjectID("p1", "w1"); got != "p1" {
		t.Errorf("with a project = %q, want p1", got)
	}
	if got := scheduledJobProjectID("", "folder"); got != "folder" {
		t.Errorf("in a local folder = %q, want folder", got)
	}
}
