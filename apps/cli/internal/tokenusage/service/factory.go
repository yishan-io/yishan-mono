package service

import (
	"path/filepath"

	"yishan/apps/cli/internal/tokenusage/pricing"
	"yishan/apps/cli/internal/tokenusage/scanner"
)

// New builds the token-usage collector: the pricing
// catalog (remote fetch + local cache under profileDir), the hourly usage store
// (SQLite-backed), and the registry of open workspaces for attribution.
func New(
	registry WorkspaceLister,
	repo Store,
	profileDir string,
) *Collector {
	cachePath := ""
	if profileDir != "" {
		cachePath = filepath.Join(profileDir, pricing.CacheFileName)
	}
	catalog := pricing.NewCatalog(cachePath, pricing.FetchPublic)
	return NewCollector(registry, repo, catalog, scanner.Default())
}
