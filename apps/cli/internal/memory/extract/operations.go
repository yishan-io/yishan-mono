package extract

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
)

// maxOperations bounds what one answer may change.
const maxOperations = 5

// Operation is one change the model asks for.
type Operation struct {
	Action     string       `json:"action"`
	Scope      memory.Scope `json:"scope"`
	Slug       string       `json:"slug"`
	Type       entry.Type   `json:"type"`
	Title      string       `json:"title"`
	Body       string       `json:"body"`
	Supersedes string       `json:"supersedes"`
}

// parseOperations reads the model's answer. It tolerates a code fence or
// prose around the JSON object.
func parseOperations(answer string) ([]Operation, error) {
	start, end := strings.Index(answer, "{"), strings.LastIndex(answer, "}")
	if start < 0 || end < start {
		return nil, fmt.Errorf("no JSON object in the answer: %q", truncate(answer, 200))
	}
	var parsed struct {
		Operations []Operation `json:"operations"`
	}
	if err := json.Unmarshal([]byte(answer[start:end+1]), &parsed); err != nil {
		return nil, fmt.Errorf("decode the answer: %w", err)
	}
	return parsed.Operations, nil
}

// scopes are the targets one job may write, with the slugs each one has.
type scopes struct {
	targets map[memory.Scope]memory.Target
	slugs   map[memory.Scope]map[string]bool
}

// check reports why op cannot be applied, or nil.
func (s scopes) check(op Operation) error {
	if _, ok := s.targets[op.Scope]; !ok {
		return fmt.Errorf("scope %q is not available", op.Scope)
	}
	if !op.Type.Valid() {
		return fmt.Errorf("unknown type %q", op.Type)
	}
	if op.Scope == memory.ScopeUser && op.Type != entry.TypePreference {
		return fmt.Errorf("the user scope holds preferences only, not %s", op.Type)
	}
	if strings.TrimSpace(op.Title) == "" || strings.TrimSpace(op.Body) == "" {
		return fmt.Errorf("title and body are required")
	}
	switch op.Action {
	case "create":
		if op.Supersedes != "" && !s.slugs[op.Scope][op.Supersedes] {
			return fmt.Errorf("supersedes unknown entry %s", op.Supersedes)
		}
	case "update":
		if !s.slugs[op.Scope][op.Slug] {
			return fmt.Errorf("updates unknown entry %q", op.Slug)
		}
	default:
		return fmt.Errorf("unknown action %q", op.Action)
	}
	return nil
}

// apply checks and applies ops as one batch; an operation that fails the
// check is logged and skipped. It returns how many were applied.
func apply(ctx context.Context, mem Memory, sc scopes, ops []Operation, source string) int {
	origin := memory.Origin{Actor: memory.ActorExtraction, BatchID: memory.NewBatchID()}
	applied := 0
	for i, op := range ops {
		if i >= maxOperations {
			log.Warn().Int("dropped", len(ops)-i).Msg("memory extraction: too many operations")
			break
		}
		if err := applyOne(ctx, mem, sc, op, origin, source); err != nil {
			log.Warn().Err(err).Str("title", op.Title).Msg("memory extraction: operation skipped")
			continue
		}
		applied++
	}
	return applied
}

func applyOne(ctx context.Context, mem Memory, sc scopes, op Operation, origin memory.Origin, source string) error {
	if err := sc.check(op); err != nil {
		return err
	}
	target := sc.targets[op.Scope]
	slug := ""
	if op.Action == "update" {
		slug = op.Slug
	}
	saved, err := mem.Save(ctx, memory.SaveRequest{
		Origin: origin, Target: target, Slug: slug, Type: op.Type, Title: strings.TrimSpace(op.Title),
		Body: op.Body, Source: source,
	})
	if err != nil {
		return err
	}
	if op.Action == "create" && op.Supersedes != "" {
		if _, err := mem.Supersede(ctx, origin, target, op.Supersedes, saved.Slug); err != nil {
			return fmt.Errorf("saved %s, but superseding %s failed: %w", saved.Slug, op.Supersedes, err)
		}
	}
	return nil
}

func truncate(text string, limit int) string {
	runes := []rune(text)
	if len(runes) <= limit {
		return text
	}
	return string(runes[:limit]) + "…"
}
