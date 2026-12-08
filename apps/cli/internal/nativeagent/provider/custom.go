package provider

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"slices"
	"strconv"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/rs/zerolog/log"
)

// ErrEndpointNotFound is returned for an endpoint id models.json does not
// define as a custom endpoint.
var ErrEndpointNotFound = errors.New("ys endpoints: no such custom endpoint")

// keylessAPIKey is stored for an endpoint saved without a key: PiG lists a
// provider's models only once it has a credential, and a server without auth
// ignores the Authorization header it is sent.
const keylessAPIKey = "none"

// EndpointConfigError reports an endpoint PiG refused after it was written;
// the previous models.json is restored.
type EndpointConfigError struct {
	ID      string
	Message string
}

func (e *EndpointConfigError) Error() string {
	return fmt.Sprintf("ys endpoints: %s was not accepted: %s", e.ID, e.Message)
}

// Endpoints lists the custom endpoints models.json defines.
func (s *Service) Endpoints(ctx context.Context) ([]Endpoint, error) {
	doc, err := loadModelsDocument(s.modelsPath)
	if err != nil {
		return nil, err
	}
	endpoints := doc.endpoints(isBuiltinProvider)
	stored, err := s.credentials.List(ctx)
	if err != nil {
		return nil, fmt.Errorf("list credentials: %w", err)
	}
	for i := range endpoints {
		endpoints[i].HasKey = endpoints[i].HasKey ||
			slices.ContainsFunc(stored, func(info ai.CredentialInfo) bool { return info.ProviderID == endpoints[i].ID })
	}
	return endpoints, nil
}

// customEndpointNames maps the provider ids models.json defines as custom
// endpoints to their names. A models.json that does not parse defines none:
// the providers stay listable while the file is being fixed.
func (s *Service) customEndpointNames() map[string]string {
	names := map[string]string{}
	doc, err := loadModelsDocument(s.modelsPath)
	if err != nil {
		log.Warn().Err(err).Msg("ys endpoints: models.json does not parse")
		return names
	}
	for _, endpoint := range doc.endpoints(isBuiltinProvider) {
		names[endpoint.ID] = endpoint.Name
	}
	return names
}

// SaveEndpoint adds endpoint (empty ID) or replaces the one with its ID, and
// returns it as saved. A non-empty apiKey replaces the stored key; an empty
// one keeps it, or for a new endpoint marks it as needing no key.
func (s *Service) SaveEndpoint(ctx context.Context, endpoint Endpoint, apiKey string) (Endpoint, error) {
	endpoint.BaseURL = normalizeBaseURL(endpoint.BaseURL)
	if err := endpoint.validate(); err != nil {
		return Endpoint{}, err
	}
	s.endpointMu.Lock()
	defer s.endpointMu.Unlock()
	doc, err := loadModelsDocument(s.modelsPath)
	if err != nil {
		return Endpoint{}, err
	}
	isNew := endpoint.ID == ""
	if isNew {
		if endpoint.ID, err = s.newEndpointID(doc, endpoint.Name); err != nil {
			return Endpoint{}, err
		}
		if apiKey == "" {
			apiKey = keylessAPIKey
		}
	} else if !doc.hasEndpoint(endpoint.ID) {
		return Endpoint{}, fmt.Errorf("%w: %s", ErrEndpointNotFound, endpoint.ID)
	}
	if err := doc.put(endpoint, apiKey != ""); err != nil {
		return Endpoint{}, &ModelsFileError{Path: s.modelsPath, Err: err}
	}
	if err := s.commitModels(ctx, doc, endpoint.ID); err != nil {
		return Endpoint{}, err
	}
	if apiKey != "" {
		if err := s.SaveAPIKey(ctx, endpoint.ID, apiKey, nil); err != nil {
			return Endpoint{}, err
		}
	}
	endpoint.HasKey = true
	return endpoint, nil
}

// RemoveEndpoint deletes a custom endpoint and its stored key.
func (s *Service) RemoveEndpoint(ctx context.Context, id string) error {
	s.endpointMu.Lock()
	defer s.endpointMu.Unlock()
	doc, err := loadModelsDocument(s.modelsPath)
	if err != nil {
		return err
	}
	if !doc.hasEndpoint(id) {
		return fmt.Errorf("%w: %s", ErrEndpointNotFound, id)
	}
	doc.remove(id)
	if err := s.commitModels(ctx, doc, id); err != nil {
		return err
	}
	return s.Remove(ctx, id)
}

// newEndpointID derives an id from name that no provider uses yet.
func (s *Service) newEndpointID(doc *modelsDocument, name string) (string, error) {
	base := endpointIDFromName(name)
	if base == "" || !endpointIDPattern.MatchString(base) {
		return "", &InvalidEndpointError{Field: "name", Reason: "needs at least one letter or digit"}
	}
	taken := func(id string) bool {
		return isBuiltinProvider(id) || doc.has(id) || s.models.GetProvider(id) != nil
	}
	id := base
	for n := 2; taken(id); n++ {
		id = base + "-" + strconv.Itoa(n)
	}
	return id, nil
}

// commitModels writes doc and reloads the model runtime from it. When PiG
// rejects the entry of id, the previous file is restored.
func (s *Service) commitModels(ctx context.Context, doc *modelsDocument, id string) error {
	previous, readErr := os.ReadFile(s.modelsPath)
	if readErr != nil && !errors.Is(readErr, fs.ErrNotExist) {
		return &ModelsFileError{Path: s.modelsPath, Err: readErr}
	}
	if err := doc.save(s.modelsPath); err != nil {
		return err
	}
	if err := s.reloadModels(ctx); err != nil {
		return err
	}
	message := providerConfigError(s.models.GetError(), id)
	if message == "" {
		return nil
	}
	if readErr != nil {
		_ = os.Remove(s.modelsPath) // best effort: there was no file before
	} else if err := writeFileAtomic(s.modelsPath, previous); err != nil {
		return &ModelsFileError{Path: s.modelsPath, Err: err}
	}
	if err := s.reloadModels(ctx); err != nil {
		return err
	}
	return &EndpointConfigError{ID: id, Message: message}
}

// reloadModels re-reads models.json without touching the network.
func (s *Service) reloadModels(ctx context.Context) error {
	result := s.models.Refresh(ctx, ai.ModelsRefreshOptions{AllowNetwork: new(false)})
	if result.Aborted {
		return fmt.Errorf("reload models: %w", context.Cause(ctx))
	}
	return nil
}

// providerConfigError picks the lines of the registry diagnostic about id.
func providerConfigError(diagnostic, id string) string {
	var lines []string
	for line := range strings.SplitSeq(diagnostic, "\n") {
		if strings.Contains(line, `Provider "`+id+`"`) {
			lines = append(lines, strings.TrimSpace(line))
		}
	}
	return strings.Join(lines, "; ")
}

func isBuiltinProvider(id string) bool { return slices.Contains(ai.GeneratedProviders, id) }
