// Package toolschema loads the Yishan agent's tool input schemas. Each native
// extension keeps one formatted JSON Schema file per tool, schemas/<tool>.json,
// embedded with go:embed, so a schema reads like the contract it is.
package toolschema

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"path"
	"slices"
	"strings"
)

// Dir is the directory, inside an extension's embedded files, that holds its schemas.
const Dir = "schemas"

// Load returns tool's schema. A missing schema is a programming error that
// Check catches in the extension's tests, so Load panics.
func Load(fsys fs.FS, tool string) json.RawMessage {
	data, err := fs.ReadFile(fsys, path.Join(Dir, tool+".json"))
	if err != nil {
		panic(fmt.Sprintf("toolschema: %s: %v", tool, err))
	}
	return data
}

// Check reports the first problem with an extension's schemas: a tool without
// a schema, a schema without a tool, or a schema that is not an object whose
// required inputs are all among its properties.
func Check(fsys fs.FS, tools []string) error {
	entries, err := fs.ReadDir(fsys, Dir)
	if err != nil {
		return fmt.Errorf("read the schemas: %w", err)
	}
	for _, entry := range entries {
		if tool, ok := strings.CutSuffix(entry.Name(), ".json"); !ok || !slices.Contains(tools, tool) {
			return fmt.Errorf("schema %s belongs to no tool", entry.Name())
		}
	}
	for _, tool := range tools {
		if err := checkSchema(fsys, tool); err != nil {
			return fmt.Errorf("%s: %w", tool, err)
		}
	}
	return nil
}

func checkSchema(fsys fs.FS, tool string) error {
	data, err := fs.ReadFile(fsys, path.Join(Dir, tool+".json"))
	if err != nil {
		return err
	}
	var schema struct {
		Type       string                     `json:"type"`
		Required   []string                   `json:"required"`
		Properties map[string]json.RawMessage `json:"properties"`
	}
	if err := json.Unmarshal(data, &schema); err != nil {
		return fmt.Errorf("parse: %w", err)
	}
	if schema.Type != "object" {
		return fmt.Errorf("type is %q, not object", schema.Type)
	}
	for _, name := range schema.Required {
		if _, ok := schema.Properties[name]; !ok {
			return fmt.Errorf("required input %q is not a property", name)
		}
	}
	return nil
}
