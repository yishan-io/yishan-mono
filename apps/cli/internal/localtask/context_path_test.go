package localtask

import (
	"errors"
	"path/filepath"
	"testing"
)

func TestContextPathGroupsTasksByCreationMonth(t *testing.T) {
	dataDir := filepath.Join("/Users/test/.yishan", "data")
	for _, createdAt := range []string{"2026-06-16", "2026-06-29 01:56:41", "2026-06-30T23:59:59.123Z"} {
		got, err := ContextPath(dataDir, Task{ID: "task-1", CreatedAt: createdAt})
		if err != nil {
			t.Fatalf("ContextPath(created %s): %v", createdAt, err)
		}
		if want := filepath.Join(dataDir, "tasks", "2026-06", "task-1"); got != want {
			t.Fatalf("ContextPath(created %s) = %q, want %q", createdAt, got, want)
		}
	}
}

func TestContextPathIgnoresTheProject(t *testing.T) {
	projectID := "project-1"
	withProject, err := ContextPath("/data", Task{ID: "task-1", ProjectID: &projectID, CreatedAt: "2026-12-05"})
	if err != nil {
		t.Fatal(err)
	}
	without, err := ContextPath("/data", Task{ID: "task-1", CreatedAt: "2026-12-05"})
	if err != nil || withProject != without {
		t.Fatalf("with project %q, without %q (%v)", withProject, without, err)
	}
}

func TestContextPathRejectsUnsafeInput(t *testing.T) {
	for name, task := range map[string]Task{
		"unsafe id":       {ID: "../task", CreatedAt: "2026-12-05"},
		"no created time": {ID: "task-1"},
		"bad month":       {ID: "task-1", CreatedAt: "2026-13-01"},
	} {
		if _, err := ContextPath("/data", task); !errors.Is(err, ErrInvalidTask) {
			t.Errorf("%s: error = %v, want %v", name, err, ErrInvalidTask)
		}
	}
	if _, err := ContextPath("", Task{ID: "task-1", CreatedAt: "2026-12-05"}); !errors.Is(err, ErrInvalidTask) {
		t.Errorf("no data dir: error = %v", err)
	}
}
