package provider

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// ModelsFileError reports a models.json that cannot be read or written. A file
// that does not parse is never overwritten.
type ModelsFileError struct {
	Path string
	Err  error
}

func (e *ModelsFileError) Error() string { return fmt.Sprintf("ys endpoints: %s: %v", e.Path, e.Err) }
func (e *ModelsFileError) Unwrap() error { return e.Err }

// modelsDocument is models.json as Yishan edits it: endpoint entries are
// replaced or removed one at a time; every other provider, and every member
// Yishan does not manage, is written back as it was read.
type modelsDocument struct {
	root      map[string]json.RawMessage
	providers map[string]json.RawMessage
}

// endpointEntry is the part of a models.json provider entry an Endpoint maps to.
type endpointEntry struct {
	Name    string            `json:"name"`
	BaseURL string            `json:"baseUrl"`
	API     string            `json:"api"`
	APIKey  string            `json:"apiKey"`
	Headers map[string]string `json:"headers"`
	Models  []struct {
		ID            string   `json:"id"`
		Name          string   `json:"name"`
		Reasoning     bool     `json:"reasoning"`
		Input         []string `json:"input"`
		ContextWindow int      `json:"contextWindow"`
		MaxTokens     int      `json:"maxTokens"`
	} `json:"models"`
}

func loadModelsDocument(path string) (*modelsDocument, error) {
	doc := &modelsDocument{root: map[string]json.RawMessage{}, providers: map[string]json.RawMessage{}}
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return doc, nil
	}
	if err != nil {
		return nil, &ModelsFileError{Path: path, Err: err}
	}
	if err := json.Unmarshal(data, &doc.root); err != nil {
		return nil, &ModelsFileError{Path: path, Err: err}
	}
	if raw, ok := doc.root["providers"]; ok {
		if err := json.Unmarshal(raw, &doc.providers); err != nil {
			return nil, &ModelsFileError{Path: path, Err: fmt.Errorf("providers: %w", err)}
		}
	}
	return doc, nil
}

// endpoints returns the entries that define a provider of their own: a base
// URL, an API and models, under an id that is not a built-in provider. An
// entry that overrides a built-in provider is left to the file.
func (d *modelsDocument) endpoints(isBuiltin func(id string) bool) []Endpoint {
	out := []Endpoint{}
	for id, raw := range d.providers {
		if isBuiltin(id) {
			continue
		}
		var entry endpointEntry
		if json.Unmarshal(raw, &entry) != nil || entry.BaseURL == "" || entry.API == "" {
			continue
		}
		out = append(out, endpointOf(id, entry))
	}
	slices.SortFunc(out, func(a, b Endpoint) int { return strings.Compare(a.ID, b.ID) })
	return out
}

func endpointOf(id string, entry endpointEntry) Endpoint {
	endpoint := Endpoint{ID: id, Name: entry.Name, BaseURL: entry.BaseURL, API: EndpointAPI(entry.API),
		Headers: entry.Headers, HasKey: entry.APIKey != ""}
	if endpoint.Name == "" {
		endpoint.Name = id
	}
	for _, model := range entry.Models {
		endpoint.Models = append(endpoint.Models, EndpointModel{ID: model.ID, Name: model.Name,
			ContextWindow: model.ContextWindow, MaxTokens: model.MaxTokens, Reasoning: model.Reasoning,
			Images: slices.Contains(model.Input, "image")})
	}
	return endpoint
}

// hasEndpoint says id is a custom endpoint of the document.
func (d *modelsDocument) hasEndpoint(id string) bool {
	return slices.ContainsFunc(d.endpoints(isBuiltinProvider), func(e Endpoint) bool { return e.ID == id })
}

func (d *modelsDocument) has(id string) bool {
	_, ok := d.providers[id]
	return ok
}

// put writes endpoint's entry, keeping members Yishan does not manage, on the
// provider and on each model it still lists. dropAPIKey removes an apiKey
// written into the file, so the stored credential takes effect.
func (d *modelsDocument) put(endpoint Endpoint, dropAPIKey bool) error {
	entry := map[string]any{}
	if raw, ok := d.providers[endpoint.ID]; ok {
		if err := json.Unmarshal(raw, &entry); err != nil {
			return fmt.Errorf("provider %s: %w", endpoint.ID, err)
		}
	}
	entry["name"] = endpoint.Name
	entry["baseUrl"] = endpoint.BaseURL
	entry["api"] = string(endpoint.API)
	if len(endpoint.Headers) > 0 {
		entry["headers"] = endpoint.Headers
	} else {
		delete(entry, "headers")
	}
	if dropAPIKey {
		delete(entry, "apiKey")
	}
	entry["models"] = mergeModels(entry["models"], endpoint.Models)
	raw, err := json.Marshal(entry)
	if err != nil {
		return fmt.Errorf("encode provider %s: %w", endpoint.ID, err)
	}
	d.providers[endpoint.ID] = raw
	return nil
}

// mergeModels builds the models list, keeping unmanaged members of a model
// already listed under the same id.
func mergeModels(current any, models []EndpointModel) []map[string]any {
	previous := map[string]map[string]any{}
	if list, ok := current.([]any); ok {
		for _, item := range list {
			if model, ok := item.(map[string]any); ok {
				if id, ok := model["id"].(string); ok {
					previous[id] = model
				}
			}
		}
	}
	out := make([]map[string]any, 0, len(models))
	for _, model := range models {
		entry := previous[model.ID]
		if entry == nil {
			entry = map[string]any{}
		}
		entry["id"] = model.ID
		setOrDelete(entry, "name", model.Name, model.Name != "")
		setOrDelete(entry, "contextWindow", model.ContextWindow, model.ContextWindow > 0)
		setOrDelete(entry, "maxTokens", model.MaxTokens, model.MaxTokens > 0)
		entry["reasoning"] = model.Reasoning
		entry["input"] = []string{"text"}
		if model.Images {
			entry["input"] = []string{"text", "image"}
		}
		out = append(out, entry)
	}
	return out
}

func setOrDelete(entry map[string]any, key string, value any, isSet bool) {
	if isSet {
		entry[key] = value
	} else {
		delete(entry, key)
	}
}

func (d *modelsDocument) remove(id string) { delete(d.providers, id) }

// save replaces path with the document, private to the user.
func (d *modelsDocument) save(path string) error {
	providers, err := json.Marshal(d.providers)
	if err != nil {
		return &ModelsFileError{Path: path, Err: err}
	}
	d.root["providers"] = providers
	data, err := json.MarshalIndent(d.root, "", "  ")
	if err != nil {
		return &ModelsFileError{Path: path, Err: err}
	}
	if err := writeFileAtomic(path, append(data, '\n')); err != nil {
		return &ModelsFileError{Path: path, Err: err}
	}
	return nil
}

func writeFileAtomic(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return fmt.Errorf("create directory: %w", err)
	}
	temp, err := os.CreateTemp(filepath.Dir(path), filepath.Base(path)+".*.tmp")
	if err != nil {
		return fmt.Errorf("create temp file: %w", err)
	}
	// Gone after a successful rename; otherwise a best-effort cleanup.
	defer func() { _ = os.Remove(temp.Name()) }()
	if _, err := temp.Write(data); err != nil {
		_ = temp.Close() // the write error is the one to report
		return fmt.Errorf("write temp file: %w", err)
	}
	if err := temp.Close(); err != nil {
		return fmt.Errorf("close temp file: %w", err)
	}
	if err := os.Rename(temp.Name(), path); err != nil {
		return fmt.Errorf("replace file: %w", err)
	}
	return nil
}
