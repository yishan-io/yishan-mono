package service

import (
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/tokenusage/pricing"
	"yishan/apps/cli/internal/tokenusage/scanner"
	"yishan/apps/cli/internal/tokenusage/store"
)

// modelPricingCacheFileName is the disk cache file for the remote model
// pricing catalog (profile-scoped).
const modelPricingCacheFileName = "token-usage-model-pricing.json"

// NewCollectorWithRepository builds the token-usage collector: the pricing
// catalog (remote fetch + local cache under profileDir), the hourly repository
// (SQLite-backed), and the registry of open workspaces for attribution.
func NewCollectorWithRepository(
	registry WorkspaceLister,
	runtime UsageUploader,
	repo store.HourlyUsageRepository,
	profileDir string,
) *Collector {
	cachePath := ""
	if strings.TrimSpace(profileDir) != "" {
		cachePath = filepath.Join(profileDir, modelPricingCacheFileName)
	}
	catalog := pricing.NewCatalog(cachePath, pricing.FetchPublicModelPrices)
	return NewCollector(registry, runtime, repo, catalog, scanner.DefaultScanners())
}
