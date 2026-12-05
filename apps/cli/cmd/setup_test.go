package cmd

import (
	"testing"

	setup "yishan/apps/cli/internal/agent/setup"
)

func TestRenderSetupStateListsTheIntegrations(t *testing.T) {
	renderData := renderSetupState(&setup.InstalledState{
		Hooks: setup.HookState{Configured: true, Agents: []string{"claude"}},
	})

	resources := make([]any, 0, len(renderData.Rows))
	for _, row := range renderData.Rows {
		resources = append(resources, row["resource"])
	}
	want := []any{"hooks", "claude-skills", "mcp"}
	if len(resources) != len(want) {
		t.Fatalf("resources = %v, want %v", resources, want)
	}
	for i := range want {
		if resources[i] != want[i] {
			t.Fatalf("resources = %v, want %v", resources, want)
		}
	}
}
