package catalog

import (
	"errors"
	"reflect"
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

func TestListModels_ClaudeListsWhatTheCLIReports(t *testing.T) {
	cli := []ModelInfo{{ID: "opus", Name: "Opus 5.5"}, {ID: "claude-opus-5-6", Name: "Opus 5.6"}}
	service := NewService(WithClaudeModels(func() ([]ModelInfo, error) { return cli, nil }))
	list, err := service.ListModels("claude", false)
	if err != nil {
		t.Fatalf("ListModels: %v", err)
	}
	if !reflect.DeepEqual(list.Models, cli) || list.Source != string(SourceCLI) {
		t.Fatalf("list = %+v", list)
	}
}

func TestListModels_ClaudeFallsBackToTheAliasesWhenTheCLIFails(t *testing.T) {
	service := NewService(WithClaudeModels(func() ([]ModelInfo, error) { return nil, errors.New("no claude") }))
	list, err := service.ListModels("claude", false)
	if err != nil {
		t.Fatalf("ListModels: %v", err)
	}
	if !reflect.DeepEqual(list.Models, claudeModels) || list.Source != string(SourceStatic) {
		t.Fatalf("list = %+v", list)
	}
}
