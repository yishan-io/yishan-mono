package service

import (
	"context"
	"strings"

	"yishan/apps/cli/internal/nativeagent/provider"
)

// ListEndpoints returns the custom model endpoints.
func (s *Service) ListEndpoints(ctx context.Context) (AgentSessionListEndpointsResult, error) {
	endpoints, err := s.deps.Agent.Providers().Endpoints(ctx)
	if err != nil {
		return AgentSessionListEndpointsResult{}, toRPCError(err)
	}
	out := make([]AgentEndpoint, 0, len(endpoints))
	for _, endpoint := range endpoints {
		out = append(out, toEndpoint(endpoint))
	}
	return AgentSessionListEndpointsResult{Endpoints: out}, nil
}

// SaveEndpoint adds or replaces a custom endpoint and returns it as saved.
func (s *Service) SaveEndpoint(ctx context.Context, req AgentSessionSaveEndpointParams) (AgentEndpoint, error) {
	input := req.Endpoint
	endpoint := provider.Endpoint{ID: input.ID, Name: strings.TrimSpace(input.Name),
		BaseURL: strings.TrimSpace(input.BaseURL), API: provider.EndpointAPI(input.API),
		Headers: trimHeaders(input.Headers), Models: make([]provider.EndpointModel, 0, len(input.Models))}
	for _, model := range input.Models {
		endpoint.Models = append(endpoint.Models, provider.EndpointModel{ID: strings.TrimSpace(model.ID),
			Name: strings.TrimSpace(model.Name), ContextWindow: model.ContextWindow, MaxTokens: model.MaxTokens,
			Reasoning: model.Reasoning, Images: model.Images})
	}
	saved, err := s.deps.Agent.Providers().SaveEndpoint(ctx, endpoint, strings.TrimSpace(req.APIKey))
	if err != nil {
		return AgentEndpoint{}, toRPCError(err)
	}
	return toEndpoint(saved), nil
}

// RemoveEndpoint deletes a custom endpoint and its stored key.
func (s *Service) RemoveEndpoint(
	ctx context.Context,
	req AgentSessionRemoveEndpointParams,
) (AgentSessionEmptyResult, error) {
	if req.ID == "" {
		return AgentSessionEmptyResult{}, invalidParams("id is required")
	}
	return AgentSessionEmptyResult{}, toRPCError(s.deps.Agent.Providers().RemoveEndpoint(ctx, req.ID))
}

// DiscoverEndpointModels lists the models an endpoint serves, which also
// checks its base URL and key.
func (s *Service) DiscoverEndpointModels(
	ctx context.Context,
	req AgentSessionDiscoverEndpointModelsParams,
) (AgentSessionDiscoverEndpointModelsResult, error) {
	models, err := s.deps.Agent.Providers().DiscoverModels(ctx, provider.DiscoverRequest{ID: req.ID,
		BaseURL: strings.TrimSpace(req.BaseURL), API: provider.EndpointAPI(req.API),
		APIKey: strings.TrimSpace(req.APIKey), Headers: trimHeaders(req.Headers)})
	if err != nil {
		return AgentSessionDiscoverEndpointModelsResult{}, toRPCError(err)
	}
	out := make([]AgentEndpointModel, 0, len(models))
	for _, model := range models {
		out = append(out, toEndpointModel(model))
	}
	return AgentSessionDiscoverEndpointModelsResult{Models: out}, nil
}

func toEndpoint(endpoint provider.Endpoint) AgentEndpoint {
	out := AgentEndpoint{ID: endpoint.ID, Name: endpoint.Name, BaseURL: endpoint.BaseURL, API: string(endpoint.API),
		Headers: endpoint.Headers, Models: make([]AgentEndpointModel, 0, len(endpoint.Models)), HasKey: endpoint.HasKey}
	if out.Headers == nil {
		out.Headers = map[string]string{}
	}
	for _, model := range endpoint.Models {
		out.Models = append(out.Models, toEndpointModel(model))
	}
	return out
}

func toEndpointModel(model provider.EndpointModel) AgentEndpointModel {
	return AgentEndpointModel{ID: model.ID, Name: model.Name, ContextWindow: model.ContextWindow,
		MaxTokens: model.MaxTokens, Reasoning: model.Reasoning, Images: model.Images}
}

// trimHeaders trims typed header names and values and drops blank names.
func trimHeaders(headers map[string]string) map[string]string {
	out := make(map[string]string, len(headers))
	for name, value := range headers {
		if name = strings.TrimSpace(name); name != "" {
			out[name] = strings.TrimSpace(value)
		}
	}
	return out
}
