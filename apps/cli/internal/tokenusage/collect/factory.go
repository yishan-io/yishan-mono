package collect

import (
	"path/filepath"

	"yishan/apps/cli/internal/tokenusage/pricing"
	"yishan/apps/cli/internal/tokenusage/scanner"
)

// New builds the token-usage collector: the pricing
// catalog (remote fetch + local cache under homeDir), the hourly usage store
// (SQLite-backed), and the registry of open workspaces for attribution.
func New(
	registry WorkspaceLister,
	repo Store,
	homeDir string,
) *Collector {
	cachePath := ""
	if homeDir != "" {
		cachePath = filepath.Join(homeDir, pricing.CacheFileName)
	}
	catalog := pricing.NewCatalog(cachePath, pricing.FetchPublic)
	return NewCollector(registry, repo, catalog, scanner.Default())
}
