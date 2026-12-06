package session

import (
	"context"
	"encoding/json"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/prompt"
)

// namedTools registers a no-op tool under each name.
func namedTools(names ...string) extension.InlineExtension {
	return extension.NamedInlineExtension{Name: "named-tools", Factory: func(api extension.API) error {
		for _, name := range names {
			api.RegisterTool(extension.ToolDefinition{
				Name: name, Label: name, Description: "the " + name + " tool",
				Parameters: json.RawMessage(`{"type":"object"}`),
				Execute: func(
					context.Context, string, json.RawMessage, extension.AgentToolUpdateCallback,
				) (extension.AgentToolResult, error) {
					return extension.AgentToolResult{}, nil
				},
			})
		}
		return nil
	}}
}

func childOptions(id, cwd string, child *Child) OpenOptions {
	return OpenOptions{SessionID: id, CWD: cwd, Child: child}
}

func TestChildRunsItsRoleWithoutAgentToolSkillsOrUserFacingRules(t *testing.T) {
	tools := namedTools(prompt.AgentToolName, "ext_a")
	f := newFixture(t, fixtureOptions{extensions: []extension.InlineExtension{tools}})
	cwd := skillWorkspace(t, f)
	recorder := &promptRecorder{}
	opts := childOptions("child", cwd, &Child{
		ParentID: "parent", ParentCWD: cwd, Role: "checker", Prompt: "CHECKER-ROLE: check the thing.",
	})
	opts.Model = f.fauxModel(t, 0, recorder.step())
	session, err := f.Open(t.Context(), opts)
	mustNoErr(t, err)
	promptAndWait(t, session, "check it")

	active := session.inner.ActiveToolNames()
	if slices.Contains(active, prompt.AgentToolName) || !slices.Contains(active, "ext_a") {
		t.Fatalf("active tools = %v, want ext_a and no %s", active, prompt.AgentToolName)
	}
	got := recorder.all()[0]
	wantParts := []string{"<delegated_task>", "<role>\nCHECKER-ROLE: check the thing.\n</role>", "<core_expectations>"}
	for _, want := range wantParts {
		if !strings.Contains(got, want) {
			t.Errorf("prompt misses %q", want)
		}
	}
	for _, unwanted := range []string{"<working_agreement>", "<communication>", "<skills>", "root-skill"} {
		if strings.Contains(got, unwanted) {
			t.Errorf("prompt contains %q", unwanted)
		}
	}
	if child := session.Child(); child == nil || child.ParentID != "parent" || child.Role != "checker" {
		t.Fatalf("Child() = %+v", child)
	}
}

func TestChildTranscriptLivesUnderItsParentAndResumes(t *testing.T) {
	f := newFixture(t, fixtureOptions{})
	parentCWD := f.workspace(t, "parent")
	childCWD := f.workspace(t, "elsewhere")
	child := &Child{ParentID: "parent", ParentCWD: parentCWD, Role: "explore", Prompt: "Explore."}
	opts := childOptions("child", childCWD, child)
	opts.Model = f.fauxModel(t, 0, reply("found it"))
	first, err := f.Open(t.Context(), opts)
	mustNoErr(t, err)
	promptAndWait(t, first, "look")
	path := first.Path()
	first.Stop()

	if dir := f.deps.History.ChildDir(parentCWD, "parent"); filepath.Dir(path) != dir {
		t.Fatalf("transcript %s, want it in %s", path, dir)
	}
	for _, cwd := range []string{parentCWD, childCWD} {
		if found, err := f.deps.History.FindTranscript(cwd, "child"); err != nil || found != "" {
			t.Fatalf("the child shows among %s's sessions: %q, %v", cwd, found, err)
		}
	}

	opts.Model = f.fauxModel(t, 0, reply("more"))
	resumed, err := f.Open(t.Context(), opts)
	mustNoErr(t, err)
	if resumed.Path() != path {
		t.Fatalf("resumed into %s, want %s", resumed.Path(), path)
	}
	promptAndWait(t, resumed, "again")
	if got := userTexts(resumed); len(got) != 2 {
		t.Fatalf("user messages after resume = %q, want both prompts", got)
	}
}

// A subagent's scope says it is one and carries its own allowlist, not the
// parent's it was opened from.
func TestChildScopeCarriesItsTools(t *testing.T) {
	child := OpenOptions{CWD: "/p", Child: &Child{ParentID: "s1"}, Tools: []string{"read"}}
	child.Scope.Tools = []string{"bash"}
	if sc := sessionScope(child); !sc.Subagent || !slices.Equal(sc.Tools, []string{"read"}) {
		t.Fatalf("child scope = %+v", sc)
	}
	child.Tools = nil
	if sc := sessionScope(child); sc.Tools != nil {
		t.Fatalf("child with every tool: scope = %+v", sc)
	}
	if sc := sessionScope(OpenOptions{CWD: "/p"}); sc.Subagent || sc.Tools != nil {
		t.Fatalf("main scope = %+v", sc)
	}
}
