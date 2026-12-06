package catalog

import (
	"slices"
	"testing"
)

func TestListModels_ClaudeListsClaudeCodeAliases(t *testing.T) {
	list, err := NewService().ListModels("claude", false)
	if err != nil {
		t.Fatalf("ListModels: %v", err)
	}
	ids := make([]string, 0, len(list.Models))
	for _, model := range list.Models {
		ids = append(ids, model.ID)
	}
	if !slices.Equal(ids, []string{"fable", "opus", "sonnet", "haiku"}) {
		t.Fatalf("ids = %v", ids)
	}
	if list.Source != string(SourceStatic) {
		t.Fatalf("source = %q", list.Source)
	}
}
