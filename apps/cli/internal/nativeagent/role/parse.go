package role

import (
	"bytes"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/MichaelKinsy/PiG/ai"
	"gopkg.in/yaml.v3"
)

const (
	frontmatterDelimiter = "---"
	byteOrderMark        = "\xEF\xBB\xBF"
)

// thinkingLevels are the reasoning levels a role may ask for.
var thinkingLevels = []ai.ModelThinkingLevel{
	ai.ThinkingOff, ai.ThinkingMinimal, ai.ThinkingLow, ai.ThinkingMedium,
	ai.ThinkingHigh, ai.ThinkingXHigh, ai.ThinkingMax,
}

// frontmatter is a role file's YAML header.
type frontmatter struct {
	Name           string    `yaml:"name"`
	Description    string    `yaml:"description"`
	Tools          *[]string `yaml:"tools"`
	Model          string    `yaml:"model"`
	Thinking       string    `yaml:"thinking"`
	Access         string    `yaml:"access"`
	Context        string    `yaml:"context"`
	MaxTurns       int       `yaml:"max_turns"`
	TimeoutSeconds int       `yaml:"timeout_seconds"`
	Disabled       bool      `yaml:"disabled"`
}

// knownKeys are the frontmatter keys this version reads; others warn.
var knownKeys = []string{
	"name", "description", "tools", "model", "thinking", "access", "context",
	"max_turns", "timeout_seconds", "disabled",
}

// Parse reads a role file: YAML frontmatter between "---" lines, then the
// prompt. It checks the fields but not the file name or the tool names. Its
// error is an *InvalidError.
func Parse(content []byte) (Role, error) {
	role, invalid := parse(content)
	if invalid != nil {
		return Role{}, invalid
	}
	return role, nil
}

func parse(content []byte) (Role, *InvalidError) {
	header, body, invalid := split(content)
	if invalid != nil {
		return Role{}, invalid
	}
	var document yaml.Node
	if err := yaml.Unmarshal(header, &document); err != nil {
		return Role{}, &InvalidError{Reason: "invalid YAML: " + err.Error()}
	}
	var fields frontmatter
	if err := document.Decode(&fields); err != nil {
		return Role{}, &InvalidError{Reason: "invalid YAML: " + err.Error()}
	}
	role, invalid := fields.role()
	if invalid != nil {
		return Role{}, invalid
	}
	if role.Prompt = strings.TrimSpace(body); role.Prompt == "" {
		return Role{}, &InvalidError{Field: "prompt", Reason: "is required after the frontmatter"}
	}
	role.Warnings = unknownKeyWarnings(&document)
	return role, nil
}

// split separates the frontmatter from the body.
func split(content []byte) (header []byte, body string, invalid *InvalidError) {
	text := strings.ReplaceAll(string(bytes.TrimPrefix(content, []byte(byteOrderMark))), "\r\n", "\n")
	first, rest, found := strings.Cut(text, "\n")
	if !found || strings.TrimSpace(first) != frontmatterDelimiter {
		return nil, "", &InvalidError{Reason: "the file must start with a --- frontmatter line"}
	}
	for offset := 0; offset < len(rest); {
		line, _, _ := strings.Cut(rest[offset:], "\n")
		if strings.TrimSpace(line) == frontmatterDelimiter {
			end := min(offset+len(line)+1, len(rest))
			return []byte(rest[:offset]), rest[end:], nil
		}
		offset += len(line) + 1
	}
	return nil, "", &InvalidError{Reason: "the frontmatter has no closing --- line"}
}

func (f frontmatter) role() (Role, *InvalidError) {
	if err := f.check(); err != nil {
		return Role{}, err
	}
	role := Role{
		Name:        f.Name,
		Description: f.Description,
		Model:       f.Model,
		Thinking:    f.Thinking,
		Access:      Access(f.Access),
		Context:     f.Context,
		MaxTurns:    f.MaxTurns,
		Timeout:     time.Duration(f.TimeoutSeconds) * time.Second,
		Disabled:    f.Disabled,
	}
	if f.Tools != nil {
		role.Tools = append([]string{}, *f.Tools...)
	}
	return role, nil
}

func (f frontmatter) check() *InvalidError {
	if strings.TrimSpace(f.Name) == "" {
		return &InvalidError{Field: "name", Reason: "is required"}
	}
	if strings.TrimSpace(f.Description) == "" {
		return &InvalidError{Field: "description", Reason: "is required"}
	}
	if err := checkTools(f.Tools); err != nil {
		return err
	}
	return f.checkSettings()
}

func checkTools(tools *[]string) *InvalidError {
	if tools == nil {
		return nil
	}
	for _, tool := range *tools {
		if strings.TrimSpace(tool) == "" {
			return &InvalidError{Field: "tools", Reason: "has an empty name"}
		}
	}
	return nil
}

func (f frontmatter) checkSettings() *InvalidError {
	if provider, id, ok := strings.Cut(f.Model, "/"); f.Model != "" && (!ok || provider == "" || id == "") {
		return &InvalidError{Field: "model", Reason: fmt.Sprintf("%q is not provider/model", f.Model)}
	}
	if f.Thinking != "" && !slices.Contains(thinkingLevels, ai.ModelThinkingLevel(f.Thinking)) {
		return &InvalidError{Field: "thinking", Reason: fmt.Sprintf("%q is not a thinking level", f.Thinking)}
	}
	if access := Access(f.Access); access != "" && access != AccessRead && access != AccessWrite {
		return &InvalidError{Field: "access", Reason: fmt.Sprintf("%q is not read or write", f.Access)}
	}
	if f.Context != "" && f.Context != ContextFork {
		return &InvalidError{Field: "context", Reason: fmt.Sprintf("%q is not %s", f.Context, ContextFork)}
	}
	if f.MaxTurns < 0 {
		return &InvalidError{Field: "max_turns", Reason: "must be positive"}
	}
	if f.TimeoutSeconds < 0 {
		return &InvalidError{Field: "timeout_seconds", Reason: "must be positive"}
	}
	return nil
}

// unknownKeyWarnings names the top-level keys Parse does not read.
func unknownKeyWarnings(document *yaml.Node) []string {
	if len(document.Content) == 0 || document.Content[0].Kind != yaml.MappingNode {
		return nil
	}
	var warnings []string
	entries := document.Content[0].Content
	for i := 0; i+1 < len(entries); i += 2 {
		if key := entries[i].Value; !slices.Contains(knownKeys, key) {
			warnings = append(warnings, fmt.Sprintf("unknown frontmatter key %q is ignored", key))
		}
	}
	return warnings
}
