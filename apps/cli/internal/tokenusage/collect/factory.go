package collect

import (
	"path/filepath"

	"yishan/apps/cli/internal/tokenusage/pricing"
	"yishan/apps/cli/internal/tokenusage/scanner"
)

// New builds the token-usage collector: the pricing
// catalog (remote fetch + local cache under cacheDir), the hourly usage store
// (SQLite-backed), and the registry of open workspaces for attribution.
func New(
	registry WorkspaceLister,
	repo Store,
	cacheDir string,
) *Collector {
	cachePath := ""
	if cacheDir != "" {
		cachePath = filepath.Join(cacheDir, pricing.CacheFileName)
	}
	catalog := pricing.NewCatalog(cachePath, pricing.FetchPublic)
	return NewCollector(registry, repo, catalog, scanner.Default())
}
