package service

// ---- custom model endpoints ----

// AgentEndpointModel is a model a custom endpoint serves; zero limits leave
// the agent's defaults.
type AgentEndpointModel struct {
	ID            string `json:"id"`
	Name          string `json:"name,omitempty"`
	ContextWindow int    `json:"contextWindow,omitempty"`
	MaxTokens     int    `json:"maxTokens,omitempty"`
	Reasoning     bool   `json:"reasoning,omitempty"`
	Images        bool   `json:"images,omitempty"`
}

// AgentEndpoint is a custom model endpoint (LiteLLM, a company gateway). Its
// API key is never sent back; HasKey says one is stored.
type AgentEndpoint struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	BaseURL string `json:"baseUrl"`
	// API is "openai-completions", "openai-responses" or "anthropic-messages".
	API     string               `json:"api"`
	Headers map[string]string    `json:"headers"`
	Models  []AgentEndpointModel `json:"models"`
	HasKey  bool                 `json:"hasKey"`
}

type AgentSessionListEndpointsResult struct {
	Endpoints []AgentEndpoint `json:"endpoints"`
}

// AgentEndpointInput is an endpoint to save: without ID it is added, with one
// it replaces that endpoint.
type AgentEndpointInput struct {
	ID      string               `json:"id,omitempty"`
	Name    string               `json:"name"`
	BaseURL string               `json:"baseUrl"`
	API     string               `json:"api"`
	Headers map[string]string    `json:"headers,omitempty"`
	Models  []AgentEndpointModel `json:"models"`
}

// AgentSessionSaveEndpointParams saves an endpoint. An empty APIKey keeps the
// stored key; for a new endpoint it means the endpoint needs none.
type AgentSessionSaveEndpointParams struct {
	Endpoint AgentEndpointInput `json:"endpoint"`
	APIKey   string             `json:"apiKey,omitempty"`
}

type AgentSessionRemoveEndpointParams struct {
	ID string `json:"id"`
}

// AgentSessionDiscoverEndpointModelsParams names an endpoint to list models
// from. An empty APIKey uses the key stored for ID.
type AgentSessionDiscoverEndpointModelsParams struct {
	ID      string            `json:"id,omitempty"`
	BaseURL string            `json:"baseUrl"`
	API     string            `json:"api"`
	APIKey  string            `json:"apiKey,omitempty"`
	Headers map[string]string `json:"headers,omitempty"`
}

type AgentSessionDiscoverEndpointModelsResult struct {
	Models []AgentEndpointModel `json:"models"`
}
