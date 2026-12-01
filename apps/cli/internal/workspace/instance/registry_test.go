package instance

import (
	"testing"

	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/workspace"
)

func TestApplyRuntime_ReportsErrorInstancesOnly(t *testing.T) {
	registry := NewRegistry(files.NewFileService())
	registry.Open(workspace.Workspace{ID: "ok", Path: "/tmp/ok", State: workspace.StateActive})
	registry.Open(workspace.Workspace{
		ID: "broken", Path: "/tmp/broken", State: workspace.StateError, Health: workspace.HealthPathMissing,
	})
	registry.Open(workspace.Workspace{ID: "closing", Path: "/tmp/closing", State: workspace.StateClosing})

	records := registry.ApplyRuntime([]workspace.Record{{ID: "ok"}, {ID: "broken"}, {ID: "closing"}, {ID: "closed"}})

	for _, id := range []string{"ok", "closing", "closed"} {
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
