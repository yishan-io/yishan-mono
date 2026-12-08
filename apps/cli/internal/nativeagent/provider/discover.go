package provider

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"
)

// discoverTimeout bounds one model listing request.
const discoverTimeout = 15 * time.Second

// EndpointRequestError reports a model listing an endpoint refused or that
// could not reach it. Status is 0 when no response arrived.
type EndpointRequestError struct {
	URL     string
	Status  int
	Message string
}

func (e *EndpointRequestError) Error() string {
	switch {
	case e.Status == http.StatusUnauthorized || e.Status == http.StatusForbidden:
		return fmt.Sprintf("%s rejected the API key (HTTP %d): %s", e.URL, e.Status, e.Message)
	case e.Status != 0:
		return fmt.Sprintf("%s answered HTTP %d: %s", e.URL, e.Status, e.Message)
	default:
		return fmt.Sprintf("cannot reach %s: %s", e.URL, e.Message)
	}
}

// DiscoverRequest names an endpoint to list models from. An empty APIKey
// uses the key stored for ID, if any.
type DiscoverRequest struct {
	ID      string
	BaseURL string
	API     EndpointAPI
	APIKey  string
	Headers map[string]string
}

// DiscoverModels lists the models an endpoint serves through its models API
// (OpenAI's /models, Anthropic's /v1/models). It also checks the base URL and
// the key before the endpoint is saved.
func (s *Service) DiscoverModels(ctx context.Context, req DiscoverRequest) ([]EndpointModel, error) {
	req.BaseURL = normalizeBaseURL(req.BaseURL)
	if err := validateBaseURL(req.BaseURL); err != nil {
		return nil, err
	}
	if !slices.Contains(endpointAPIs, req.API) {
		return nil, &InvalidEndpointError{Field: "api", Reason: fmt.Sprintf("%q is not supported", req.API)}
	}
	if req.APIKey == "" && req.ID != "" {
		stored, err := s.credentials.Read(ctx, req.ID)
		if err != nil {
			return nil, fmt.Errorf("read key of %s: %w", req.ID, err)
		}
		if stored != nil {
			req.APIKey = stored.Key
		}
	}
	ctx, cancel := context.WithTimeout(ctx, discoverTimeout)
	defer cancel()
	request, err := newModelsRequest(ctx, req)
	if err != nil {
		return nil, err
	}
	return fetchModels(request)
}

func newModelsRequest(ctx context.Context, req DiscoverRequest) (*http.Request, error) {
	url := req.BaseURL + "/models"
	if req.API == APIAnthropicMessages && !strings.HasSuffix(req.BaseURL, "/v1") {
		url = req.BaseURL + "/v1/models"
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, &EndpointRequestError{URL: url, Message: err.Error()}
	}
	for name, value := range req.Headers {
		request.Header.Set(name, value)
	}
	if req.APIKey != "" && req.APIKey != keylessAPIKey {
		if req.API == APIAnthropicMessages { // as PiG sends it to an Anthropic endpoint
			request.Header.Set("x-api-key", req.APIKey)
		} else {
			request.Header.Set("Authorization", "Bearer "+req.APIKey)
		}
	}
	if req.API == APIAnthropicMessages {
		request.Header.Set("anthropic-version", "2023-06-01")
	}
	return request, nil
}

// modelsResponse is the listing both OpenAI and Anthropic return.
type modelsResponse struct {
	Data []struct {
		ID          string `json:"id"`
		DisplayName string `json:"display_name"`
	} `json:"data"`
}

func fetchModels(request *http.Request) ([]EndpointModel, error) {
	url := request.URL.String()
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return nil, &EndpointRequestError{URL: url, Message: err.Error()}
	}
	defer func() { _ = response.Body.Close() }() // read fully below; close error is irrelevant
	body, err := io.ReadAll(io.LimitReader(response.Body, 4<<20))
	if err != nil {
		return nil, &EndpointRequestError{URL: url, Status: response.StatusCode, Message: err.Error()}
	}
	if response.StatusCode < 200 || response.StatusCode > 299 {
		return nil, &EndpointRequestError{URL: url, Status: response.StatusCode, Message: snippet(body)}
	}
	var listing modelsResponse
	if err := json.Unmarshal(body, &listing); err != nil {
		return nil, &EndpointRequestError{URL: url, Status: response.StatusCode,
			Message: "the answer is not a model list: " + snippet(body)}
	}
	models := make([]EndpointModel, 0, len(listing.Data))
	for _, model := range listing.Data {
		if model.ID != "" {
			models = append(models, EndpointModel{ID: model.ID, Name: model.DisplayName})
		}
	}
	slices.SortFunc(models, func(a, b EndpointModel) int { return strings.Compare(a.ID, b.ID) })
	return models, nil
}

// snippet is the start of a response body, for an error message.
func snippet(body []byte) string {
	text := strings.TrimSpace(string(body))
	if len(text) > 300 {
		text = text[:300] + "…"
	}
	if text == "" {
		return "(empty response)"
	}
	return text
}
