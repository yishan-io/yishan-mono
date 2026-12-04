package pricing

import (
	"context"
	"math"
	"regexp"
	"strings"
)

// NewStaticCatalog builds a catalog seeded with the given prices (tests and
// deterministic callers).
func NewStaticCatalog(prices map[string]Price) Catalog {
	return newStatic(prices)
}

// MicrosPerUSD is the micros-USD unit multiplier used to convert dollar
// amounts to the micros-USD cost representation.
const MicrosPerUSD = 1_000_000

// Catalog estimates the micros-USD cost of a token usage for a model and owns
// the remote price refresh. Scanners and the collector depend on this
// interface, never on the concrete catalog internals.
type Catalog interface {
	// EstimateCost returns the estimated cost in micros-USD for the given
	// token counts, or 0 when the model is not priced.
	EstimateCost(
		model string,
		inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens int64,
	) int64
	// HasPrices reports whether the catalog currently holds any prices.
	HasPrices() bool
	// RefreshIfStale refreshes the remote prices when they are stale and no
	// refresh is running, and reports whether it did. The caller owns the
	// goroutine it runs on; ctx ends the fetch.
	RefreshIfStale(ctx context.Context) (bool, error)
}

// Price is the per-token cost of a model in USD.
type Price struct {
	InputCostPerToken      float64 `json:"inputCostPerToken"`
	OutputCostPerToken     float64 `json:"outputCostPerToken"`
	CacheReadCostPerToken  float64 `json:"cacheReadCostPerToken"`
	CacheWriteCostPerToken float64 `json:"cacheWriteCostPerToken"`
}

var modelVersionDotPattern = regexp.MustCompile(`(\d)\.(\d)`)

// EstimateCost implements Catalog.
func (catalog *priceCatalog) EstimateCost(
	model string,
	inputTokens int64,
	outputTokens int64,
	cacheReadTokens int64,
	cacheWriteTokens int64,
	reasoningTokens int64,
) int64 {
	if catalog == nil {
		return 0
	}
	pricing, ok := catalog.lookup(model)
	if !ok {
		return 0
	}
	cacheReadCostPerToken := pricing.CacheReadCostPerToken
	if cacheReadCostPerToken <= 0 {
		cacheReadCostPerToken = pricing.InputCostPerToken
	}
	cacheWriteCostPerToken := pricing.CacheWriteCostPerToken
	if cacheWriteCostPerToken <= 0 {
		cacheWriteCostPerToken = pricing.InputCostPerToken
	}
	totalUSD := float64(inputTokens)*pricing.InputCostPerToken +
		float64(outputTokens+reasoningTokens)*pricing.OutputCostPerToken +
		float64(cacheReadTokens)*cacheReadCostPerToken +
		float64(cacheWriteTokens)*cacheWriteCostPerToken
	if totalUSD <= 0 {
		return 0
	}
	return int64(math.Round(totalUSD * MicrosPerUSD))
}

func candidates(model string) []string {
	normalizedModel := normalizeKey(model)
	if normalizedModel == "" || normalizedModel == "unknown" {
		return nil
	}

	seen := make(map[string]struct{}, 12)
	candidates := make([]string, 0, 12)
	appendCandidate := func(candidate string) {
		candidate = normalizeAlias(candidate)
		if candidate == "" {
			return
		}
		if _, ok := seen[candidate]; ok {
			return
		}
		seen[candidate] = struct{}{}
		candidates = append(candidates, candidate)
	}

	queue := []string{normalizedModel}
	seenQueue := map[string]struct{}{normalizedModel: {}}
	for len(queue) > 0 {
		candidate := queue[0]
		queue = queue[1:]
		appendCandidate(candidate)
		for _, stripped := range strippedModelPrefixes(candidate) {
			if _, ok := seenQueue[stripped]; ok {
				continue
			}
			seenQueue[stripped] = struct{}{}
			queue = append(queue, stripped)
		}
	}

	return candidates
}

func strippedModelPrefixes(model string) []string {
	stripped := make([]string, 0, 4)
	trimmed := model
	for {
		separatorIndex := strings.Index(trimmed, "/")
		if separatorIndex < 0 || separatorIndex == len(trimmed)-1 {
			break
		}
		trimmed = trimmed[separatorIndex+1:]
		stripped = append(stripped, trimmed)
	}

	dotTrimmed := model
	for {
		separatorIndex := strings.Index(dotTrimmed, ".")
		if separatorIndex < 0 || separatorIndex == len(dotTrimmed)-1 {
			break
		}
		next := dotTrimmed[separatorIndex+1:]
		if next == "" || !startsWithLetter(next) {
			break
		}
		dotTrimmed = next
		stripped = append(stripped, dotTrimmed)
	}

	return stripped
}

func startsWithLetter(value string) bool {
	if value == "" {
		return false
	}
	first := value[0]
	return first >= 'a' && first <= 'z'
}

func normalizeAlias(model string) string {
	model = normalizeKey(model)
	if model == "" {
		return ""
	}
	model = strings.TrimSuffix(model, "@default")
	model = strings.ReplaceAll(model, "_", "-")
	for {
		next := modelVersionDotPattern.ReplaceAllString(model, `$1-$2`)
		if next == model {
			break
		}
		model = next
	}
	return model
}

func normalizeKey(model string) string {
	return strings.TrimSpace(strings.ToLower(model))
}
