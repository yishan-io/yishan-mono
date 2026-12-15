package localtask_test

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
)

func TestTemplates_GetReturnsOnlyBuiltIn(t *testing.T) {
	directory := t.TempDir()
	stale := `{"version":1,"templates":[{"id":"bug","name":"Bug","content":"## Steps"}],"agentDefaultId":"bug"}`
	if err := os.WriteFile(filepath.Join(directory, "task-templates.json"), []byte(stale), 0o600); err != nil {
		t.Fatal(err)
	}
	service := domain.NewService(domain.Deps{DataDir: directory})
	result, err := service.GetTaskTemplates(context.Background(), struct{}{})
	if err != nil {
		t.Fatalf("GetTaskTemplates: %v", err)
	}
	if result.AgentDefaultID != domain.BuiltInTemplate().ID || len(result.Templates) != 1 ||
		result.Templates[0] != domain.BuiltInTemplate() {
		t.Fatalf("templates = %#v, want the built-in template only", result)
	}
	if result.Templates[0].Content == "" {
		t.Fatal("built-in template has no content")
	}
}
