package service

import (
	"slices"
	"strings"
	"testing"
)

func TestBuiltinRolesListOnlyKnownTools(t *testing.T) {
	f := newFixture(t)
	roles, err := f.service.ListRoles(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, role := range roles.Roles {
		if len(role.Warnings) > 0 {
			t.Errorf("%s warns: %v", role.Name, role.Warnings)
		}
	}
	tools, err := f.service.ListTools(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	names := toolNames(tools.Tools)
	for _, want := range []string{"read", "bash", "memory_search", "workspace_create", "lsp_fix", "codegraph_search"} {
		if !slices.Contains(names, want) {
			t.Errorf("tools %v lack %s", names, want)
		}
	}
	if slices.Contains(names, "Agent") {
		t.Error("a role may not list Agent")
	}
}

func TestRolesAreEditedThroughTheService(t *testing.T) {
	f := newFixture(t)
	builtin, err := f.service.RoleDetail(t.Context(), AgentRoleNameParams{Name: "explore"})
	if err != nil || builtin.Source != "builtin" {
		t.Fatalf("explore = %+v, %v", builtin, err)
	}
	if builtin.MaxTurns != 0 || builtin.TimeoutSeconds != 0 {
		t.Fatalf("explore has limits: %+v", builtin)
	}
	limits := "max_turns: 30\ntimeout_seconds: 600\n"
	override := strings.Replace(
		builtin.Content,
		"  - web_fetch\n",
		"  - web_fetch\n  - nope\n  - mcp__docs__*\n"+limits,
		1,
	)
	_, err = f.service.SaveRole(t.Context(), AgentSessionSaveRoleParams{
		Name: "explore", Content: override, ExpectedOriginalContent: &builtin.Content,
	})
	if err != nil {
		t.Fatal(err)
	}
	if detail, _ := f.service.RoleDetail(t.Context(), AgentRoleNameParams{Name: "explore"}); !detail.Overrides ||
		detail.MaxTurns != 30 || detail.TimeoutSeconds != 600 {
		t.Fatalf("after saving = %+v", detail)
	}
	roles, err := f.service.ListRoles(t.Context())
	explore := roles.Roles[slices.IndexFunc(roles.Roles, func(r AgentRoleInfo) bool { return r.Name == "explore" })]
	if err != nil || !explore.Overrides || !slices.Equal(explore.Warnings, []string{`unknown tool "nope" is ignored`}) {
		t.Fatalf("explore = %+v, %v", explore, err)
	}
	if _, err := f.service.SaveRole(t.Context(), AgentSessionSaveRoleParams{
		Name: "explore", Content: builtin.Content, ExpectedOriginalContent: &builtin.Content,
	}); reasonOf(t, err) != ReasonInvalidParams {
		t.Fatalf("saving over a change = %v", err)
	}
	if _, err := f.service.RemoveRole(t.Context(), AgentRoleNameParams{Name: "explore"}); err != nil {
		t.Fatal(err)
	}
	if detail, _ := f.service.RoleDetail(t.Context(), AgentRoleNameParams{Name: "explore"}); detail.Overrides {
		t.Fatalf("after restoring = %+v", detail)
	}
}
