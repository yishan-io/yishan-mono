package provider

import (
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"strings"
)

// EndpointAPI is the wire protocol a custom endpoint speaks, named as PiG's
// models.json names it.
type EndpointAPI string

const (
	// APIOpenAICompletions is OpenAI-compatible chat completions
	// (LiteLLM, vLLM, Ollama, most company gateways).
	APIOpenAICompletions EndpointAPI = "openai-completions"
	// APIOpenAIResponses is the OpenAI Responses API.
	APIOpenAIResponses EndpointAPI = "openai-responses"
	// APIAnthropicMessages is the Anthropic Messages API.
	APIAnthropicMessages EndpointAPI = "anthropic-messages"
)

var endpointAPIs = []EndpointAPI{APIOpenAICompletions, APIOpenAIResponses, APIAnthropicMessages}

// Endpoint is a custom model endpoint: a provider the user defines with its
// own base URL and models. It is stored as a provider entry of models.json; its
// API key is kept in the credential store under the same id.
type Endpoint struct {
	// ID is the provider id models and sessions refer to.
	ID      string
	Name    string
	BaseURL string
	API     EndpointAPI
	// Headers are extra request headers, such as a team or routing header.
	Headers map[string]string
	Models  []EndpointModel
	// HasKey says an API key is stored for the endpoint. Output only.
	HasKey bool
}

// EndpointModel is a model a custom endpoint serves. A zero ContextWindow or
// MaxTokens leaves PiG's default.
type EndpointModel struct {
	ID            string
	Name          string
	ContextWindow int
	MaxTokens     int
	Reasoning     bool
	Images        bool
}

// InvalidEndpointError reports an endpoint that cannot be saved.
type InvalidEndpointError struct {
	Field  string
	Reason string
}

func (e *InvalidEndpointError) Error() string {
	return fmt.Sprintf("ys endpoints: %s %s", e.Field, e.Reason)
}

var endpointIDPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]*$`)

// validate checks the fields a caller sets; ID is checked by the caller,
// which may derive it from the name.
func (e Endpoint) validate() error {
	if e.Name == "" {
		return &InvalidEndpointError{Field: "name", Reason: "is required"}
	}
	if err := validateBaseURL(e.BaseURL); err != nil {
		return err
	}
	if !slices.Contains(endpointAPIs, e.API) {
		return &InvalidEndpointError{Field: "api", Reason: fmt.Sprintf("%q is not supported", e.API)}
	}
	for name := range e.Headers {
		if name == "" || strings.ContainsAny(name, " :\r\n") {
			return &InvalidEndpointError{Field: "headers", Reason: fmt.Sprintf("%q is not a header name", name)}
		}
	}
	return validateModels(e.Models)
}

func validateBaseURL(raw string) error {
	parsed, err := url.Parse(raw)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return &InvalidEndpointError{
			Field:  "baseUrl",
			Reason: "must be an http(s) URL such as https://llm.example.com/v1",
		}
	}
	return nil
}

func validateModels(models []EndpointModel) error {
	if len(models) == 0 {
		return &InvalidEndpointError{Field: "models", Reason: "need at least one model"}
	}
	seen := make(map[string]bool, len(models))
	for _, model := range models {
		if model.ID == "" {
			return &InvalidEndpointError{Field: "models", Reason: "need an id"}
		}
		if seen[model.ID] {
			return &InvalidEndpointError{Field: "models", Reason: fmt.Sprintf("list %q twice", model.ID)}
		}
		if model.ContextWindow < 0 || model.MaxTokens < 0 {
			return &InvalidEndpointError{Field: "models", Reason: "token limits must not be negative"}
		}
		seen[model.ID] = true
	}
	return nil
}

// endpointIDFromName derives a provider id from a display name:
// "Acme LiteLLM" → "acme-litellm".
func endpointIDFromName(name string) string {
	var id strings.Builder
	dash := false
	for _, r := range strings.ToLower(name) {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			id.WriteRune(r)
			dash = false
		case id.Len() > 0 && !dash:
			id.WriteByte('-')
			dash = true
		}
	}
	return strings.TrimSuffix(id.String(), "-")
}

// normalizeBaseURL drops a trailing slash, as PiG appends paths itself.
func normalizeBaseURL(raw string) string { return strings.TrimRight(raw, "/") }
