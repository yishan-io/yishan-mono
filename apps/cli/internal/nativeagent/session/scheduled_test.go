package session

import (
	"errors"
	"path/filepath"
	"testing"
)

func TestScheduledTranscriptLivesOutOfTheSessionListAndResumes(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "project")
	opts := OpenOptions{SessionID: "scheduled-run", CWD: cwd, Scheduled: true}
	opts.Model = f.fauxModel(t, 0, reply("checked"))
	first, err := f.Open(t.Context(), opts)
	mustNoErr(t, err)
	promptAndWait(t, first, "check")
	path := first.Path()
	first.Stop()

	if dir := f.deps.History.ScheduledDir(cwd); filepath.Dir(path) != dir {
		t.Fatalf("transcript %s, want it in %s", path, dir)
	}
	if found, err := f.deps.History.FindTranscript(cwd, "scheduled-run"); err != nil || found != "" {
		t.Fatalf("the scheduled run shows among the cwd's sessions: %q, %v", found, err)
	}
	listed, err := f.deps.History.List(cwd)
	mustNoErr(t, err)
	if len(listed) != 0 {
		t.Fatalf("listed sessions = %+v, want none", listed)
	}

	opts.Model = f.fauxModel(t, 0, reply("more"))
	resumed, err := f.Open(t.Context(), opts)
	mustNoErr(t, err)
	defer resumed.Stop()
	if resumed.Path() != path {
		t.Fatalf("resumed into %s, want %s", resumed.Path(), path)
	}
}

func TestScheduledRejectsASubagent(t *testing.T) {
	err := ValidateOpenOptions(OpenOptions{
		SessionID: "s", CWD: "/tmp", Scheduled: true,
		Child: &Child{ParentID: "p", ParentCWD: "/tmp", Role: "explore"},
	})
	var invalid *InvalidOptionsError
	if !errors.As(err, &invalid) || invalid.Field != "Scheduled" {
		t.Fatalf("err = %v, want an invalid Scheduled option", err)
	}
}
