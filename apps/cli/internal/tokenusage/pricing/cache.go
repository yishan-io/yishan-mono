package pricing

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/rs/zerolog/log"
)

const (
	catalogURL = "https://raw.githubusercontent.com/BerriAI/litellm/main/" +
		"model_prices_and_context_window.json"
	cacheTTL     = 24 * time.Hour
	fetchTimeout = 2 * time.Second
	// CacheFileName is the disk cache file for the remote catalog (profile-scoped).
	CacheFileName = "token-usage-model-pricing.json"
)

type rawModelPrice struct {
	InputCostPerToken            float64 `json:"input_cost_per_token"`
	OutputCostPerToken           float64 `json:"output_cost_per_token"`
	CacheReadInputCostPerToken   float64 `json:"cache_read_input_token_cost"`
	CacheCreateInputCostPerToken float64 `json:"cache_creation_input_token_cost"`
}

type priceCatalog struct {
	mu         sync.RWMutex
	fetchedAt  time.Time
	prices     map[string]Price
	aliases    map[string]string
	cachePath  string
	fetch      func(context.Context) (map[string]Price, error)
	refreshing bool
}

type diskCache struct {
	FetchedAt string           `json:"fetchedAt"`
	Prices    map[string]Price `json:"prices"`
}

// NewCatalog builds a catalog with the given disk cache path and fetch
// function. A nil cachePath disables the local cache.
func NewCatalog(cachePath string, fetch func(context.Context) (map[string]Price, error)) Catalog {
	catalog := &priceCatalog{
		prices:    make(map[string]Price),
		aliases:   make(map[string]string),
		cachePath: cachePath,
		fetch:     fetch,
	}
	if strings.TrimSpace(cachePath) == "" {
		return catalog
	}
	cacheFile, err := loadCache(cachePath)
	if err != nil {
		if !os.IsNotExist(err) {
			log.Warn().Err(err).Str("path", cachePath).Msg("failed to load token usage model pricing cache")
		}
		return catalog
	}
	catalog.fetchedAt = cacheFile.fetchedAtUTC()
	catalog.setPricesLocked(clonePrices(cacheFile.Prices))
	return catalog
}

func clonePrices(prices map[string]Price) map[string]Price {
	if len(prices) == 0 {
		return make(map[string]Price)
	}
	cloned := make(map[string]Price, len(prices))
	for key, pricing := range prices {
		cloned[key] = pricing
	}
	return cloned
}

func newStatic(prices map[string]Price) *priceCatalog {
	catalog := &priceCatalog{}
	catalog.setPricesLocked(clonePrices(prices))
	return catalog
}

func (catalog *priceCatalog) setPricesLocked(prices map[string]Price) {
	catalog.prices = prices
	catalog.aliases = buildAliases(prices)
}

func (catalog *priceCatalog) lookup(model string) (Price, bool) {
	catalog.mu.RLock()
	defer catalog.mu.RUnlock()
	for _, candidate := range candidates(model) {
		canonicalKey, ok := catalog.aliases[candidate]
		if !ok {
			continue
		}
		pricing, ok := catalog.prices[canonicalKey]
		if ok {
			return pricing, true
		}
	}
	return Price{}, false
}

// HasPrices implements Catalog.
func (catalog *priceCatalog) HasPrices() bool {
	catalog.mu.RLock()
	defer catalog.mu.RUnlock()
	return len(catalog.prices) > 0
}

func buildAliases(prices map[string]Price) map[string]string {
	aliases := make(map[string]string, len(prices)*4)
	for canonicalKey := range prices {
		for _, alias := range candidates(canonicalKey) {
			existing, hasExisting := aliases[alias]
			if !hasExisting || shouldPreferCanonicalModelKey(canonicalKey, existing) {
				aliases[alias] = canonicalKey
			}
		}
	}
	return aliases
}

func shouldPreferCanonicalModelKey(candidate string, existing string) bool {
	candidateDepth := strings.Count(candidate, "/") + strings.Count(candidate, ".")
	existingDepth := strings.Count(existing, "/") + strings.Count(existing, ".")
	if candidateDepth != existingDepth {
		return candidateDepth < existingDepth
	}
	if len(candidate) != len(existing) {
		return len(candidate) < len(existing)
	}
	return candidate < existing
}

func (catalog *priceCatalog) RefreshIfStaleAsync(onSuccess func()) {
	catalog.mu.Lock()
	if catalog.refreshing || !catalog.shouldRefreshLocked(time.Now().UTC()) {
		catalog.mu.Unlock()
		return
	}
	catalog.refreshing = true
	catalog.mu.Unlock()

	go func() {
		defer func() {
			catalog.mu.Lock()
			catalog.refreshing = false
			catalog.mu.Unlock()
		}()

		ctx, cancel := context.WithTimeout(context.Background(), fetchTimeout)
		defer cancel()
		if err := catalog.refresh(ctx); err != nil {
			log.Warn().
				Err(err).
				Str("url", catalogURL).
				Msg("failed to refresh token usage model pricing cache")
			return
		}
		if onSuccess != nil {
			onSuccess()
		}
	}()
}

func (catalog *priceCatalog) shouldRefreshLocked(now time.Time) bool {
	if catalog.cachePath == "" || catalog.fetch == nil {
		return false
	}
	if catalog.fetchedAt.IsZero() {
		return true
	}
	return now.Sub(catalog.fetchedAt) >= cacheTTL
}

func (catalog *priceCatalog) refresh(ctx context.Context) error {
	if catalog.fetch == nil {
		return nil
	}
	prices, err := catalog.fetch(ctx)
	if err != nil {
		return err
	}
	if len(prices) == 0 {
		return fmt.Errorf("empty model pricing catalog response")
	}

	now := time.Now().UTC()
	normalizedPrices := clonePrices(prices)
	if catalog.cachePath != "" {
		if err := saveCache(catalog.cachePath, diskCache{
			FetchedAt: now.Format(time.RFC3339Nano),
			Prices:    normalizedPrices,
		}); err != nil {
			catalog.mu.Lock()
			catalog.setPricesLocked(normalizedPrices)
			catalog.mu.Unlock()
			return err
		}
	}

	catalog.mu.Lock()
	catalog.fetchedAt = now
	catalog.setPricesLocked(normalizedPrices)
	catalog.mu.Unlock()
	return nil
}

func (file diskCache) fetchedAtUTC() time.Time {
	if file.FetchedAt == "" {
		return time.Time{}
	}
	parsed, err := time.Parse(time.RFC3339Nano, file.FetchedAt)
	if err != nil {
		return time.Time{}
	}
	return parsed.UTC()
}

func loadCache(path string) (diskCache, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return diskCache{}, err
	}
	if len(raw) == 0 {
		return diskCache{}, nil
	}
	var parsed diskCache
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return diskCache{}, fmt.Errorf("parse pricing cache %q: %w", path, err)
	}
	return parsed, nil
}

func saveCache(path string, cacheFile diskCache) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return fmt.Errorf("create pricing cache dir for %q: %w", path, err)
	}
	raw, err := json.MarshalIndent(cacheFile, "", "  ")
	if err != nil {
		return fmt.Errorf("encode pricing cache: %w", err)
	}
	tempPath := path + ".tmp"
	if err := os.WriteFile(tempPath, raw, 0o600); err != nil {
		return fmt.Errorf("write pricing cache temp file %q: %w", tempPath, err)
	}
	if err := os.Rename(tempPath, path); err != nil {
		_ = os.Remove(tempPath)
		return fmt.Errorf("replace pricing cache file %q: %w", path, err)
	}
	return nil
}

func FetchPublic(ctx context.Context) (map[string]Price, error) {
	return fetchFrom(ctx, http.DefaultClient, catalogURL)
}

func fetchFrom(ctx context.Context, client *http.Client, url string) (map[string]Price, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("build model pricing request: %w", err)
	}
	response, err := client.Do(request)
	if err != nil {
		return nil, fmt.Errorf("fetch model pricing catalog: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("fetch model pricing catalog: unexpected status %d", response.StatusCode)
	}
	var raw map[string]rawModelPrice
	if err := json.NewDecoder(response.Body).Decode(&raw); err != nil {
		return nil, fmt.Errorf("decode model pricing catalog: %w", err)
	}
	prices := make(map[string]Price, len(raw))
	for model, pricing := range raw {
		prices[normalizeKey(model)] = Price{
			InputCostPerToken:      pricing.InputCostPerToken,
			OutputCostPerToken:     pricing.OutputCostPerToken,
			CacheReadCostPerToken:  pricing.CacheReadInputCostPerToken,
			CacheWriteCostPerToken: pricing.CacheCreateInputCostPerToken,
		}
	}
	return prices, nil
}
