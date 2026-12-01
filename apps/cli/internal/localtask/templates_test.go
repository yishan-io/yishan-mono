package localtask_test

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
)

const templatesFileName = "task-templates.json"

func newTemplateService(dataDir string) *domain.Service {
	return domain.NewService(domain.Deps{DataDir: dataDir})
}

func getTemplates(t *testing.T, service *domain.Service) domain.TemplatesResult {
	t.Helper()
	result, err := service.GetTaskTemplates(context.Background(), struct{}{})
	if err != nil {
		t.Fatalf("GetTaskTemplates: %v", err)
	}
	return result
}

func setTemplates(service *domain.Service, templates []domain.Template, agentDefaultID string) error {
	_, err := service.SetTaskTemplates(
		context.Background(), domain.SetTemplatesParams{Templates: templates, AgentDefaultID: agentDefaultID},
	)
	return err
}

func TestTemplates_BuiltInContentIsEmbedded(t *testing.T) {
	content := domain.BuiltInTemplate().Content
	if !strings.HasPrefix(content, "## Goal\n") || !strings.Contains(content, "## Acceptance Criteria\n\n- \n") {
		t.Fatalf("built-in content = %q", content)
	}
}

func TestTemplates_GetDefaultsForMissingAndCorruptFilesWithoutWriting(t *testing.T) {
	for _, test := range []struct {
		name     string
		contents string
	}{
		{name: "missing"},
		{name: "corrupt", contents: "not json"},
	} {
		t.Run(test.name, func(t *testing.T) {
			directory := t.TempDir()
			path := filepath.Join(directory, templatesFileName)
			if test.contents != "" {
				if err := os.WriteFile(path, []byte(test.contents), 0o600); err != nil {
					t.Fatalf("write corrupt file: %v", err)
				}
			}
			assertDefaultTemplates(t, getTemplates(t, newTemplateService(directory)))
			contents, err := os.ReadFile(path)
			if test.contents == "" && !errors.Is(err, os.ErrNotExist) {
				t.Fatalf("get wrote the templates file: %v", err)
			}
			if test.contents != "" && string(contents) != test.contents {
				t.Fatalf("get rewrote the templates file: %q", contents)
			}
		})
	}
}

func TestTemplates_GetFallsBackToBuiltInAgentDefault(t *testing.T) {
	directory := t.TempDir()
	if err := os.WriteFile(
		filepath.Join(directory, templatesFileName),
		[]byte(`{"templates":[{"id":"custom","name":"Custom","content":"Content"}],"agentDefaultId":"missing"}`),
		0o600,
	); err != nil {
		t.Fatalf("write templates: %v", err)
	}
	result := getTemplates(t, newTemplateService(directory))
	if result.AgentDefaultID != domain.BuiltInTemplate().ID || len(result.Templates) != 2 {
		t.Fatalf("templates = %#v", result)
	}
}

func TestTemplates_SetRoundTripsCustomTemplates(t *testing.T) {
	service := newTemplateService(t.TempDir())
	custom := domain.Template{ID: "custom", Name: "Custom", Content: "Describe work"}
	if err := setTemplates(service, []domain.Template{custom}, custom.ID); err != nil {
		t.Fatalf("SetTaskTemplates: %v", err)
	}
	result := getTemplates(t, service)
	if result.AgentDefaultID != custom.ID || len(result.Templates) != 2 || result.Templates[1] != custom {
		t.Fatalf("templates = %#v", result)
	}
}

func TestTemplates_SetProtectsBuiltInTemplate(t *testing.T) {
	service := newTemplateService(t.TempDir())
	custom := domain.Template{ID: "custom", Name: "Custom", Content: "Content"}
	replaced := domain.Template{ID: domain.BuiltInTemplate().ID, Name: "Changed", Content: "Changed"}
	if err := setTemplates(service, []domain.Template{replaced, custom}, replaced.ID); err != nil {
		t.Fatalf("SetTaskTemplates: %v", err)
	}
	result := getTemplates(t, service)
	if result.Templates[0] != domain.BuiltInTemplate() || len(result.Templates) != 2 {
		t.Fatalf("templates = %#v", result)
	}
}

func TestTemplates_SetRejectsInvalidTemplates(t *testing.T) {
	valid := domain.Template{ID: "custom", Name: "Custom", Content: "Content"}
	tooMany := make([]domain.Template, 21)
	for index := range tooMany {
		tooMany[index] = domain.Template{ID: string(rune('a' + index)), Name: "Name", Content: "Content"}
	}
	for _, test := range []struct {
		name           string
		templates      []domain.Template
		agentDefaultID string
	}{
		{name: "missing ID", templates: []domain.Template{
			{Name: "Name", Content: "Content"},
		}, agentDefaultID: "default"},
		{name: "long name", templates: []domain.Template{
			{ID: "long", Name: strings.Repeat("n", 101), Content: "Content"},
		}, agentDefaultID: "default"},
		{name: "too many", templates: tooMany, agentDefaultID: "default"},
		{name: "missing agent default", templates: []domain.Template{valid}, agentDefaultID: "missing"},
	} {
		t.Run(test.name, func(t *testing.T) {
			err := setTemplates(newTemplateService(t.TempDir()), test.templates, test.agentDefaultID)
			if !errors.Is(err, domain.ErrInvalidTemplates) {
				t.Fatalf("SetTaskTemplates error = %v, want invalid templates", err)
			}
		})
	}
}

func TestTemplates_SetAllowsOnlyBuiltInTemplate(t *testing.T) {
	service := newTemplateService(t.TempDir())
	if err := setTemplates(service, nil, domain.BuiltInTemplate().ID); err != nil {
		t.Fatalf("SetTaskTemplates: %v", err)
	}
	assertDefaultTemplates(t, getTemplates(t, service))
}

func TestTemplates_InvalidSetKeepsSavedFile(t *testing.T) {
	directory := t.TempDir()
	service := newTemplateService(directory)
	if err := setTemplates(service, []domain.Template{{ID: "one", Name: "One", Content: "First"}}, "one"); err != nil {
		t.Fatalf("initial SetTaskTemplates: %v", err)
	}
	path := filepath.Join(directory, templatesFileName)
	before, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read initial file: %v", err)
	}
	if err := setTemplates(service, nil, "missing"); !errors.Is(err, domain.ErrInvalidTemplates) {
		t.Fatalf("invalid SetTaskTemplates error = %v, want invalid templates", err)
	}
	after, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read final file: %v", err)
	}
	if string(after) != string(before) {
		t.Fatal("invalid SetTaskTemplates changed the saved file")
	}
}

func assertDefaultTemplates(t *testing.T, result domain.TemplatesResult) {
	t.Helper()
	if result.AgentDefaultID != domain.BuiltInTemplate().ID || len(result.Templates) != 1 ||
		result.Templates[0] != domain.BuiltInTemplate() {
		t.Fatalf("templates = %#v, want built-in defaults", result)
	}
}
