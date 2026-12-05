package prompt

import (
	"flag"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

var update = flag.Bool("update", false, "rewrite the golden files")

func builtinTools() []Tool {
	return []Tool{
		{Name: "read", Snippet: "Read file contents"},
		{Name: "bash", Snippet: "Execute bash commands"},
		{Name: "edit", Snippet: "Make precise file edits", Guidelines: []string{"Use edit for precise changes"}},
		{Name: "write", Snippet: "Create or overwrite files"},
	}
}

func fullInput() Input {
	tools := append(
		builtinTools(),
		Tool{Name: AgentToolName, Snippet: "Delegate a task to a subagent"},
		Tool{
			Name:       "task_write",
			Snippet:    "Write to the current Local Task",
			Guidelines: []string{"Record decisions in the task"},
		},
	)
	return Input{
		CWD:          "/work/repo",
		Tools:        tools,
		Guidelines:   []string{"Prefer rg over grep", "Use edit for precise changes"},
		ContextFiles: []ContextFile{{Path: "/work/repo/AGENTS.md", Content: "Run go test before committing."}},
		Skills: []Skill{
			{Name: "context-task", Description: "Track work in .my-context", Path: "/skills/context-task/SKILL.md"},
			{Name: "code-review", Description: "Review <diffs> & findings", Path: "/skills/code-review/SKILL.md"},
		},
	}
}

func assertGolden(t *testing.T, name, got string) {
	t.Helper()
	path := filepath.Join("testdata", name+".golden")
	if *update {
		if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read golden (run with -update to create it): %v", err)
	}
	if got != string(want) {
		t.Fatalf("%s differs from %s; rerun with -update after checking the change:\n%s", name, path, got)
	}
}

func TestRenderMinimal(t *testing.T) {
	assertGolden(t, "minimal", Render(Input{CWD: "/work/repo", Tools: builtinTools()}))
}

func TestRenderFull(t *testing.T) {
	assertGolden(t, "full", Render(fullInput()))
}

// subagentInput is fullInput as a subagent sees it: a role, no skills (a
// subagent loads none) and no Agent tool (subagents do not delegate).
func subagentInput() Input {
	in := fullInput()
	in.Skills = nil
	in.Tools = slices.DeleteFunc(in.Tools, func(tool Tool) bool { return tool.Name == AgentToolName })
	in.Tools = append(in.Tools, Tool{Name: "ask_user", Snippet: "Ask the user a question"})
	in.Role = &Role{Name: "explore", Prompt: "You are a read-only exploration specialist.\n"}
	return in
}

func TestRenderSubagent(t *testing.T) {
	assertGolden(t, "subagent", Render(subagentInput()))
}

// A subagent works for another session, not for the user: the user-facing
// rules give way to the delegated task and its role.
func TestRenderSubagentLeavesOutUserFacingRules(t *testing.T) {
	rendered := Render(subagentInput())
	for _, absent := range []string{"<working_agreement>", "<task_record>", "<communication>", "<subagents>"} {
		if strings.Contains(rendered, absent) {
			t.Errorf("subagent prompt has %s", absent)
		}
	}
	present := []string{
		"<delegated_task>", "Ask the user only when", "<core_expectations>",
		"<role>\nYou are a read-only exploration specialist.\n</role>",
	}
	for _, want := range present {
		if !strings.Contains(rendered, want) {
			t.Errorf("subagent prompt misses %q", want)
		}
	}
	if main := Render(fullInput()); strings.Contains(main, "<delegated_task>") || strings.Contains(main, "<role>") {
		t.Error("a main session's prompt has subagent sections")
	}
}

func TestRenderIsDeterministic(t *testing.T) {
	if first, second := Render(fullInput()), Render(fullInput()); first != second {
		t.Fatal("same input rendered differently")
	}
}

// The prompt must not point the model at skills, roles or tools it lacks.
func TestRenderOmitsWhatIsUnavailable(t *testing.T) {
	rendered := Render(Input{CWD: "/w", Tools: builtinTools()})
	absentParts := []string{
		"<task_record>", "<subagents>", "<skills>", "<project_context>", "context-task", "starting-task",
		"code-review", "Skills are optional", "use subagents when", "pig", "Pi environment",
	}
	for _, absent := range absentParts {
		if strings.Contains(rendered, absent) {
			t.Errorf("minimal prompt mentions %q", absent)
		}
	}
	full := Render(fullInput())
	presentParts := []string{
		"<task_record>", "<subagents>", "`context-task`", "`code-review`", "Skills are optional",
		"Run go test before committing.",
	}
	for _, present := range presentParts {
		if !strings.Contains(full, present) {
			t.Errorf("full prompt misses %q", present)
		}
	}
	if strings.Contains(full, "starting-task") {
		t.Error("full prompt mentions starting-task, which is not an available skill")
	}
}

func TestRenderListsSkillsOnlyWithAReadingTool(t *testing.T) {
	in := fullInput()
	in.Tools = []Tool{{Name: "edit", Snippet: "Edit"}}
	if strings.Contains(Render(in), "<available_skills>") {
		t.Fatal("skills listed without a tool that can read them")
	}
}

func TestFromOptionsDropsHiddenToolsAndDisabledSkills(t *testing.T) {
	in := FromOptions(extension.BuildSystemPromptOptions{
		Cwd:           "/w",
		SelectedTools: []string{"read", "secret", "bash"},
		HiddenTools:   []string{"secret"},
		ToolSnippets:  map[string]string{"read": "Read", "secret": "Hidden", "bash": "Bash"},
		Skills: []extension.SystemPromptSkill{
			{Name: "on", FilePath: "/on"},
			{Name: "off", FilePath: "/off", DisableModelInvocation: true},
		},
	})
	if len(in.Tools) != 2 || in.Tools[0].Name != "read" || in.Tools[1].Name != "bash" || in.Tools[0].Snippet != "Read" {
		t.Fatalf("tools = %+v", in.Tools)
	}
	if len(in.Skills) != 1 || in.Skills[0].Name != "on" {
		t.Fatalf("skills = %+v", in.Skills)
	}
}

func TestInstructionsParseIntoTheirSections(t *testing.T) {
	var names []string
	for _, b := range blocks {
		names = append(names, b.name)
	}
	want := "delegated_task working_agreement task_record core_expectations subagents communication default_bias"
	if got := strings.Join(names, " "); got != want || !strings.HasPrefix(identity, "You are Yishan's coding agent") {
		t.Fatalf("sections = %s, identity = %q", got, identity)
	}
	for _, bad := range []string{"if weather sunny", "if main and weather", "when main", "if main and"} {
		if _, _, err := parseInstructions("## a\n- x <!-- " + bad + " -->\n"); err == nil {
			t.Fatalf("the condition %q was accepted", bad)
		}
	}
}
