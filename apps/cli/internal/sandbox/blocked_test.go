package sandbox

import (
	"testing"
)

func TestCommand_LimitsChangedOnlyForWhatAProcessKeeps(t *testing.T) {
	service := newTestService(`{"write":{"mode":"off"},"network":{"mode":"off"}}`)
	command, err := service.Prepare(t.Context(), Launch{
		Owner: Owner{Kind: OwnerChat, SessionID: "s", ProjectID: "p"}, WorkspacePath: t.TempDir(), Binary: "/bin/sh",
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, step := range []struct {
		stored string
		want   bool
	}{
		{`{"write":{"mode":"off"},"network":{"mode":"off"}}`, false},
		{`{"write":{"mode":"off"},"network":{"mode":"off","domains":["a.test"]}}`, false},
		{`{"write":{"mode":"off","folders":["/x"]},"network":{"mode":"off"}}`, true},
		{`{"write":{"mode":"off"},"projects":{"p":{"write":{"folders":["/x"]}}}}`, true},
		{`{"write":{"mode":"off"},"projects":{"other":{"write":{"folders":["/x"]}}}}`, false},
		{`{"write":{"mode":"enforce"}}`, true},
		{`{"network":{"mode":"record"}}`, true},
		{`not json`, false}, // the next start reports it
	} {
		service.deps.Preferences = preferenceStub{value: step.stored}
		if got := command.LimitsChanged(t.Context()); got != step.want {
			t.Errorf("with %s: changed = %v, want %v", step.stored, got, step.want)
		}
	}
	if (Command{}).LimitsChanged(t.Context()) {
		t.Error("a command without a sandbox service changed")
	}
}

func TestSummarizeBlocked_ListsEachFolderOnceWithItsPrograms(t *testing.T) {
	got := summarizeBlocked([]Write{
		{Folder: "/y", Program: "sh", Blocked: true},
		{Folder: "/x", Program: "claude", Blocked: true},
		{Folder: "/x", Program: "sh", Blocked: true},
		{Folder: "/x", Program: "sh", Blocked: true},
		{Folder: "/z", Program: "sh"}, // recorded, not blocked
	})
	want := blockedWritesHeader + "\n- /x (claude, sh)\n- /y (sh)"
	if got != want {
		t.Errorf("got %q, want %q", got, want)
	}
	if got := summarizeBlocked([]Write{{Folder: "/z", Program: "sh"}}); got != "" {
		t.Errorf("without blocked writes: %q", got)
	}
}

func TestCommand_BlockedWritesOfARun(t *testing.T) {
	needsSandbox(t)
	store := &memoryStore{writes: []Write{
		{SessionID: "run", Folder: "/x", Program: "claude", Blocked: true},
		{SessionID: "other", Folder: "/y", Program: "claude", Blocked: true},
	}}
	service := newTestService(`{"write":{"mode":"enforce"}}`)
	service.deps.Store = store
	service.recorder.store = store
	command, err := service.Prepare(t.Context(), Launch{
		Owner: Owner{Kind: OwnerRun, SessionID: "run"}, WorkspacePath: t.TempDir(), Binary: "/bin/sh",
	})
	if err != nil {
		t.Fatal(err)
	}
	defer command.Release()
	if got, want := command.BlockedWrites(t.Context()), blockedWritesHeader+"\n- /x (claude)"; got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}
