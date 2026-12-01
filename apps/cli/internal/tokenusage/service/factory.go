package service

import (
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/tokenusage/pricing"
	"yishan/apps/cli/internal/tokenusage/scanner"
	"yishan/apps/cli/internal/tokenusage/store"
)

// New builds the token-usage collector: the pricing
// catalog (remote fetch + local cache under profileDir), the hourly repository
// (SQLite-backed), and the registry of open workspaces for attribution.
func New(
	registry WorkspaceLister,
	repo store.Repository,
	profileDir string,
) *Collector {
	cachePath := ""
	if strings.TrimSpace(profileDir) != "" {
		cachePath = filepath.Join(profileDir, pricing.CacheFileName)
	}
	catalog := pricing.NewCatalog(cachePath, pricing.FetchPublic)
	return NewCollector(registry, repo, catalog, scanner.Default())
}
