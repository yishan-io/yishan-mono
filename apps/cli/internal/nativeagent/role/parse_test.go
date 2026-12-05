package role

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
)

const fullRole = `---
name: checker
description: Checks things.
tools:
  - read
  - grep
model: anthropic/claude-sonnet-5-5
thinking: high
access: read
context: fork
max_turns: 12
timeout_seconds: 90
disabled: true
---

Check the thing.
`

func TestParse_ReadsEveryField(t *testing.T) {
	role, err := Parse([]byte(fullRole))
	if err != nil {
		t.Fatal(err)
	}
	want := Role{
		Name: "checker", Description: "Checks things.", Prompt: "Check the thing.",
		Tools: []string{"read", "grep"}, Model: "anthropic/claude-sonnet-5-5", Thinking: "high",
		Access: AccessRead, Context: ContextFork, MaxTurns: 12, Timeout: 90 * time.Second, Disabled: true,
	}
	if !equalRoles(role, want) {
		t.Fatalf("role = %+v, want %+v", role, want)
	}
}

func TestParse_ToolsAbsentInheritsAndEmptyListGrantsNone(t *testing.T) {
	inherit, err := Parse([]byte("---\nname: a\ndescription: d\n---\nbody\n"))
	if err != nil {
		t.Fatal(err)
	}
	if inherit.Tools != nil {
		t.Fatalf("no tools key: Tools = %#v, want nil", inherit.Tools)
	}
	none, err := Parse([]byte("---\nname: a\ndescription: d\ntools: []\n---\nbody\n"))
	if err != nil {
		t.Fatal(err)
	}
	if none.Tools == nil || len(none.Tools) != 0 {
		t.Fatalf("tools: []: Tools = %#v, want an empty list", none.Tools)
	}
}

func TestParse_AcceptsCRLFAndAByteOrderMark(t *testing.T) {
	content := byteOrderMark + strings.ReplaceAll("---\nname: a\ndescription: d\n---\n\nbody\n", "\n", "\r\n")
	role, err := Parse([]byte(content))
	if err != nil {
		t.Fatal(err)
	}
	if role.Name != "a" || role.Prompt != "body" {
		t.Fatalf("role = %+v", role)
	}
}

func TestParse_WarnsAboutUnknownKeys(t *testing.T) {
	role, err := Parse([]byte("---\nname: a\ndescription: d\nacess: read\n---\nbody\n"))
	if err != nil {
		t.Fatal(err)
	}
	if len(role.Warnings) != 1 || !strings.Contains(role.Warnings[0], `"acess"`) {
		t.Fatalf("warnings = %v", role.Warnings)
	}
}

func TestParse_RejectsInvalidFiles(t *testing.T) {
	const header = "---\nname: a\ndescription: d\n"
	cases := map[string]struct{ content, field string }{
		"no frontmatter":    {"name: a\n", ""},
		"unclosed":          {"---\nname: a\n", ""},
		"bad yaml":          {"---\nname: [a\n---\nbody\n", ""},
		"no name":           {"---\ndescription: d\n---\nbody\n", "name"},
		"no description":    {"---\nname: a\n---\nbody\n", "description"},
		"no prompt":         {header + "---\n\n", "prompt"},
		"empty tool":        {header + "tools: [read, '']\n---\nbody\n", "tools"},
		"model without id":  {header + "model: anthropic\n---\nbody\n", "model"},
		"unknown thinking":  {header + "thinking: extreme\n---\nbody\n", "thinking"},
		"unknown access":    {header + "access: admin\n---\nbody\n", "access"},
		"unknown context":   {header + "context: full\n---\nbody\n", "context"},
		"negative turns":    {header + "max_turns: -1\n---\nbody\n", "max_turns"},
		"negative timeout":  {header + "timeout_seconds: -5\n---\nbody\n", "timeout_seconds"},
		"tools not a list":  {header + "tools: read\n---\nbody\n", ""},
		"disabled not bool": {header + "disabled: maybe\n---\nbody\n", ""},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := Parse([]byte(tc.content))
			var invalid *InvalidError
			if !errors.As(err, &invalid) {
				t.Fatalf("err = %v, want an *InvalidError", err)
			}
			if invalid.Field != tc.field {
				t.Fatalf("field = %q, want %q (%v)", invalid.Field, tc.field, err)
			}
		})
	}
}

// equalRoles compares the fields Parse sets.
func equalRoles(a, b Role) bool {
	return a.Name == b.Name && a.Description == b.Description && a.Prompt == b.Prompt &&
		slices.Equal(a.Tools, b.Tools) && a.Model == b.Model && a.Thinking == b.Thinking &&
		a.Access == b.Access && a.Context == b.Context && a.MaxTurns == b.MaxTurns &&
		a.Timeout == b.Timeout && a.Disabled == b.Disabled
}
