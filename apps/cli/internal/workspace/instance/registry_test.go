package instance

import (
	"testing"

	"yishan/apps/cli/internal/workspace"
)

func TestApplyRuntime_ReportsErrorInstancesOnly(t *testing.T) {
	registry := NewRegistry()
	registry.Open(workspace.Workspace{ID: "ok", Path: "/tmp/ok", State: workspace.StateActive})
	registry.Open(workspace.Workspace{
		ID: "broken", Path: "/tmp/broken", State: workspace.StateError, Health: workspace.HealthPathMissing,
	})

	records := registry.ApplyRuntime([]workspace.Record{{ID: "ok"}, {ID: "broken"}, {ID: "closed"}})

	for _, id := range []string{"ok", "closed"} {
		for _, record := range records {
			if record.ID == id && (record.State != workspace.StateActive || record.Health != nil) {
				t.Fatalf("%s = %q/%v, want active without health", id, record.State, record.Health)
			}
		}
	}
	broken := records[1]
	if broken.State != workspace.StateError || broken.Health == nil || *broken.Health != "path-missing" {
		t.Fatalf("broken = %q/%v, want error/path-missing", broken.State, broken.Health)
	}
}

func TestApplyRuntime_MarksFolderProjectWorkspacesNonGit(t *testing.T) {
	registry := NewRegistry()
	registry.Open(workspace.Workspace{ID: "folder", Path: "/tmp/folder", State: workspace.StateActive, NonGit: true})
	registry.Open(workspace.Workspace{ID: "repo", Path: "/tmp/repo", State: workspace.StateActive})

	records := registry.ApplyRuntime([]workspace.Record{{ID: "folder"}, {ID: "repo"}, {ID: "closed"}})

	if !records[0].NonGit || records[1].NonGit || records[2].NonGit {
		t.Fatalf("nonGit = %v/%v/%v, want true/false/false", records[0].NonGit, records[1].NonGit, records[2].NonGit)
	}
}
