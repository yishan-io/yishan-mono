package session

import (
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/coding/extension"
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
		{"child without parent", childOptions("a", cwd, &Child{ParentCWD: cwd, Role: "r"}), "Child.ParentID"},
		{"child parent with separator", childOptions("a", cwd, &Child{ParentID: "p/q", ParentCWD: cwd, Role: "r"}),
			"Child.ParentID"},
		{"child without parent cwd", childOptions("a", cwd, &Child{ParentID: "p", Role: "r"}), "Child.ParentCWD"},
		{"child without role", childOptions("a", cwd, &Child{ParentID: "p", ParentCWD: cwd}), "Child.Role"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := f.Open(t.Context(), tc.opts)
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
	dir := f.deps.History.DirFor(cwd)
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

func TestOpenToolsAllowlistRegistersOnlyTheListedTools(t *testing.T) {
	f := newFixture(t, fixtureOptions{extensions: []extension.InlineExtension{namedTools("ext_a", "ext_b")}})
	cwd := f.workspace(t, "tools")
	cases := []struct {
		name   string
		tools  []string
		active []string
	}{
		{"default selection", nil, []string{"read", "bash", "edit", "write", "ext_a", "ext_b"}},
		// grep and ls are built-ins that are off by default: listing turns them on.
		{"allowlist", []string{"read", "grep", "ls", "ext_a"}, []string{"read", "grep", "ls", "ext_a"}},
		{"empty allowlist", []string{}, []string{}},
		// Names the session lacks, such as codegraph or memory tools, are left out.
		{"read only", ReadOnlyTools(), []string{"read", "grep", "find", "ls"}},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			session, err := f.Open(t.Context(), OpenOptions{SessionID: fmt.Sprint("t", i), CWD: cwd, Tools: tc.tools})
			mustNoErr(t, err)
			if got := session.inner.ActiveToolNames(); !slices.Equal(got, tc.active) {
				t.Fatalf("active tools = %v, want %v", got, tc.active)
			}
			if tc.tools == nil {
				return
			}
			var registered []string
			for _, info := range session.inner.GetAllTools() {
				registered = append(registered, info.Name)
			}
			if !slices.Equal(registered, tc.active) {
				t.Fatalf("registered tools = %v, want only %v", registered, tc.active)
			}
		})
	}
}
