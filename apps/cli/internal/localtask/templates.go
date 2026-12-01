package localtask

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"unicode/utf8"
)

const (
	maxTemplates             = 20
	maxTemplateNameLength    = 100
	maxTemplateContentLength = 10_000
	templatesFileName        = "task-templates.json"
	templatesVersion         = 1
	builtInTemplateID        = "default"
)

// standardTemplateContent is the Markdown body of the built-in template.
//
//go:embed templates/standard.md
var standardTemplateContent string

// ErrInvalidTemplates reports a template collection that breaks the limits.
var ErrInvalidTemplates = errors.New("invalid task templates")

// Template is one personal Markdown task description template.
type Template struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Content string `json:"content"`
}

// TemplatesData is the content of task-templates.json in the account data dir.
type TemplatesData struct {
	Version        int        `json:"version"`
	Templates      []Template `json:"templates"`
	AgentDefaultID string     `json:"agentDefaultId"`
}

// BuiltInTemplate returns the standard task template.
func BuiltInTemplate() Template {
	return Template{ID: builtInTemplateID, Name: "Standard task", Content: standardTemplateContent}
}

// GetTaskTemplates returns the current template collection and agent default.
func (s *Service) GetTaskTemplates(_ context.Context, _ struct{}) (TemplatesResult, error) {
	templates, err := s.loadTemplates()
	if err != nil {
		return TemplatesResult{}, err
	}
	return TemplatesResult{Templates: templates.Templates, AgentDefaultID: templates.AgentDefaultID}, nil
}

// SetTaskTemplates replaces the full custom template collection.
func (s *Service) SetTaskTemplates(_ context.Context, req SetTemplatesParams) (TemplatesResult, error) {
	templates := normalizeTemplates(TemplatesData{Templates: req.Templates, AgentDefaultID: req.AgentDefaultID})
	if err := validateTemplates(templates); err != nil {
		return TemplatesResult{}, err
	}
	if err := s.writeTemplates(templates); err != nil {
		return TemplatesResult{}, err
	}
	return TemplatesResult{Templates: templates.Templates, AgentDefaultID: templates.AgentDefaultID}, nil
}

// loadTemplates reads the saved templates. A missing, corrupt, or invalid
// file reads as the defaults; the file is written only by SetTaskTemplates.
func (s *Service) loadTemplates() (TemplatesData, error) {
	contents, err := os.ReadFile(s.templatesPath())
	if errors.Is(err, os.ErrNotExist) {
		return defaultTemplates(), nil
	}
	if err != nil {
		return TemplatesData{}, fmt.Errorf("read task templates: %w", err)
	}
	var templates TemplatesData
	if err := json.Unmarshal(contents, &templates); err != nil {
		return defaultTemplates(), nil
	}
	templates = normalizeTemplates(templates)
	if !hasTemplate(templates.Templates, templates.AgentDefaultID) {
		templates.AgentDefaultID = builtInTemplateID
	}
	if validateTemplates(templates) != nil {
		return defaultTemplates(), nil
	}
	return templates, nil
}

// writeTemplates replaces task-templates.json without exposing a partial write.
func (s *Service) writeTemplates(templates TemplatesData) error {
	contents, err := json.Marshal(templates)
	if err != nil {
		return fmt.Errorf("marshal task templates: %w", err)
	}
	if err := os.MkdirAll(s.deps.DataDir, 0o755); err != nil {
		return fmt.Errorf("create task templates directory: %w", err)
	}
	temporaryFile, err := os.CreateTemp(s.deps.DataDir, templatesFileName+"-*")
	if err != nil {
		return fmt.Errorf("create task templates temporary file: %w", err)
	}
	temporaryPath := temporaryFile.Name()
	defer func() { _ = os.Remove(temporaryPath) }()
	if err := writeTemporaryDocument(temporaryFile, string(contents)); err != nil {
		return err
	}
	if err := os.Rename(temporaryPath, s.templatesPath()); err != nil {
		return fmt.Errorf("replace task templates file: %w", err)
	}
	return nil
}

func (s *Service) templatesPath() string {
	return filepath.Join(s.deps.DataDir, templatesFileName)
}

func defaultTemplates() TemplatesData {
	return TemplatesData{
		Version: templatesVersion, Templates: []Template{BuiltInTemplate()}, AgentDefaultID: builtInTemplateID,
	}
}

// normalizeTemplates puts the built-in template first and drops any saved
// copy of it, so callers cannot change or remove it.
func normalizeTemplates(templates TemplatesData) TemplatesData {
	normalized := make([]Template, 0, len(templates.Templates)+1)
	normalized = append(normalized, BuiltInTemplate())
	for _, template := range templates.Templates {
		if template.ID != builtInTemplateID {
			normalized = append(normalized, template)
		}
	}
	templates.Version = templatesVersion
	templates.Templates = normalized
	return templates
}

func validateTemplates(templates TemplatesData) error {
	if len(templates.Templates)-1 > maxTemplates {
		return ErrInvalidTemplates
	}
	for _, template := range templates.Templates[1:] {
		if !isValidCustomTemplate(template) {
			return ErrInvalidTemplates
		}
	}
	if !hasTemplate(templates.Templates, templates.AgentDefaultID) {
		return ErrInvalidTemplates
	}
	return nil
}

func isValidCustomTemplate(template Template) bool {
	if template.ID == "" || template.Name == "" || template.Content == "" {
		return false
	}
	return utf8.RuneCountInString(template.Name) <= maxTemplateNameLength &&
		utf8.RuneCountInString(template.Content) <= maxTemplateContentLength
}

func hasTemplate(templates []Template, id string) bool {
	for _, template := range templates {
		if template.ID == id {
			return true
		}
	}
	return false
}
