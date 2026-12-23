package catalog

import (
	"fmt"
	"time"

	"github.com/rs/zerolog/log"
	agentkind "yishan/apps/cli/internal/agent/kind"
)

// modelSource lists an agent's models: from its CLI when it can report them,
// otherwise from a built-in static list.
type modelSource struct {
	cli    func() ([]ModelInfo, error)
	static []ModelInfo
}

type Service struct {
	sources map[string]modelSource
	cache   *cache
}

// Option changes how a Service lists models.
type Option func(*Service)

// WithClaudeModels lists Claude Code's models from the CLI, as fetch reports
// them; its aliases stay the fallback.
func WithClaudeModels(fetch func() ([]ModelInfo, error)) Option {
	return func(s *Service) {
		source := s.sources[agentkind.Claude]
		source.cli = fetch
		s.sources[agentkind.Claude] = source
	}
}

func NewService(opts ...Option) *Service {
	s := &Service{
		sources: map[string]modelSource{
			agentkind.OpenCode: {cli: opencodeFetcher{}.Fetch},
			agentkind.Claude:   {static: claudeModels},
			agentkind.Codex:    {static: staticModels(codexStaticModels)},
			agentkind.Gemini:   {static: staticModels(geminiStaticModels)},
			agentkind.Pi:       {static: staticModels(piStaticModels)},
			agentkind.Copilot:  {cli: copilotFetcher{}.Fetch, static: staticModels(copilotStaticModels)},
			agentkind.Cursor:   {cli: cursorFetcher{}.Fetch, static: staticModels(cursorStaticModels)},
		},
		cache: newCache(DefaultCacheTTL),
	}
	for _, opt := range opts {
		opt(s)
	}
	return s
}

func (s *Service) ListModels(agentKind string, forceRefresh bool) (*AgentModelList, error) {
	if !forceRefresh {
		if cached, ok := s.cache.get(agentKind); ok {
			return &cached, nil
		}
	}

	src, ok := s.sources[agentKind]
	if !ok {
		return nil, fmt.Errorf("unknown agent kind: %s", agentKind)
	}

	models, source, err := fetchWithFallback(agentKind, src)
	if err != nil {
		return nil, fmt.Errorf("fetch models for %q: %w", agentKind, err)
	}

	now := time.Now()
	entry := AgentModelList{
		AgentKind:   agentKind,
		Models:      models,
		Source:      string(source),
		FetchedAt:   now.UnixMilli(),
		CacheExpiry: now.Add(DefaultCacheTTL).UnixMilli(),
	}
	s.cache.set(agentKind, entry)
	return &entry, nil
}

func fetchWithFallback(agentKind string, src modelSource) ([]ModelInfo, FetchSource, error) {
	if src.cli != nil {
		models, err := src.cli()
		if err == nil && len(models) > 0 {
			return models, SourceCLI, nil
		}
		log.Warn().Err(err).Str("agentKind", agentKind).Msg("CLI model fetch failed or empty, trying static fallback")
	}
	if len(src.static) > 0 {
		return src.static, SourceStatic, nil
	}
	return nil, SourceError, fmt.Errorf("no models available for %q", agentKind)
}
