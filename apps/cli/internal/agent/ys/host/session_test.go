package host

import (
	"errors"
	"path/filepath"
	"strings"
	"testing"
)

func TestOpenValidatesOptions(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "v")
	cases := []struct {
		name  string
		opts  OpenOptions
		field string
	}{
		{"missing id", OpenOptions{CWD: cwd}, "SessionID"},
		{"id with separator", OpenOptions{SessionID: "a/b", CWD: cwd}, "SessionID"},
		{"missing cwd", OpenOptions{SessionID: "a"}, "CWD"},
		{"half model", OpenOptions{SessionID: "a", CWD: cwd, Model: ModelRef{Provider: "faux"}}, "Model"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := f.host.Open(t.Context(), tc.opts)
			var invalid *InvalidOptionsError
			if !errors.As(err, &invalid) || invalid.Field != tc.field {
				t.Fatalf("err = %v, want InvalidOptionsError for %s", err, tc.field)
			}
		})
	}
}

func TestSessionTranscriptLivesUnderSessionsRoot(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "proj")
	session := f.open(t, "s-1", cwd, f.fauxModel(t, 0, reply("first"), reply("second")))
	promptAndWait(t, session, "one")
	promptAndWait(t, session, "two")

	path := session.Path()
	dir := f.host.SessionDirFor(cwd)
	if filepath.Dir(path) != dir || !strings.HasSuffix(path, "_s-1.jsonl") {
		t.Fatalf("transcript %s, want <timestamp>_s-1.jsonl in %s", path, dir)
	}
	if !strings.HasPrefix(filepath.Base(dir), "--") || !strings.HasSuffix(dir, "-ws-proj--") {
		t.Fatalf("session dir %s does not use the --<cwd>-- encoding", dir)
	}
}

func TestOpenResumesExistingTranscript(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "resume")
	first := f.open(t, "r-1", cwd, f.fauxModel(t, 0, reply("first reply")))
	promptAndWait(t, first, "hello")
	path := first.Path()
	first.Stop()

	resumed := f.open(t, "r-1", cwd, f.fauxModel(t, 0, reply("second reply")))
	defer resumed.Stop()
	if resumed.Path() != path {
		t.Fatalf("resumed into %s, want %s", resumed.Path(), path)
	}
	promptAndWait(t, resumed, "again")
	if got := userTexts(resumed); len(got) != 2 {
		t.Fatalf("user messages after resume = %q, want both prompts", got)
	}
}

func TestStoppedSessionIDCanBeReopened(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	cwd := f.workspace(t, "reopen")
	model := f.fauxModel(t, 0, reply("ok"))
	f.open(t, "x", cwd, model).Stop()
	f.open(t, "x", cwd, model).Stop()
}
