package contextlink

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/workspace"
)

// MergeEntries adds shared context entries to the recursive listing.
func MergeEntries(
	ctx context.Context, root, path string, entries []files.Entry,
) ([]files.Entry, error) {
	contextEntries, err := listContextLinkEntries(ctx, root, path)
	if err != nil {
		return nil, err
	}
	if len(contextEntries) == 0 {
		return entries, nil
	}
	return mergeContextEntries(ctx, entries, contextEntries)
}

func mergeContextEntries(ctx context.Context, entries, contextEntries []files.Entry) ([]files.Entry, error) {
	entryByPath := make(map[string]files.Entry, len(entries)+len(contextEntries))
	for _, group := range [][]files.Entry{entries, contextEntries} {
		for _, entry := range group {
			if err := ctx.Err(); err != nil {
				return nil, err
			}
			entryByPath[entry.Path] = entry
		}
	}
	merged := make([]files.Entry, 0, len(entryByPath))
	for _, entry := range entryByPath {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		merged = append(merged, entry)
	}
	sort.Slice(merged, func(left, right int) bool { return merged[left].Path < merged[right].Path })
	return merged, ctx.Err()
}

func listContextLinkEntries(ctx context.Context, root string, path string) ([]files.Entry, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	cleanPath := filepath.ToSlash(filepath.Clean(path))
	if cleanPath == "." {
		cleanPath = ""
	}
	if cleanPath != "" && cleanPath != workspace.ContextLinkName() &&
		!strings.HasPrefix(cleanPath, workspace.ContextLinkName()+"/") {
		return nil, nil
	}
	contextRoot, entries, err := resolveListingContext(ctx, root, cleanPath)
	if err != nil {
		return nil, err
	}
	if contextRoot == "" {
		return entries, nil
	}
	err = filepath.WalkDir(contextRoot, func(fullPath string, entry os.DirEntry, walkErr error) error {
		return appendContextEntry(ctx, contextRoot, cleanPath, fullPath, entry, walkErr, &entries)
	})
	if err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return entries, nil
}

func resolveListingContext(ctx context.Context, root, cleanPath string) (string, []files.Entry, error) {
	linkPath := filepath.Join(root, workspace.ContextLinkName())
	contextInfo, err := os.Stat(linkPath)
	if ctx.Err() != nil {
		return "", nil, ctx.Err()
	}
	if err != nil || !contextInfo.IsDir() {
		return "", contextLinkFallbackEntry(linkPath, cleanPath), ctx.Err()
	}
	contextRoot, err := filepath.EvalSymlinks(linkPath)
	if ctx.Err() != nil {
		return "", nil, ctx.Err()
	}
	if err != nil {
		return "", contextLinkFallbackEntry(linkPath, cleanPath), ctx.Err()
	}
	entries := []files.Entry{}
	if cleanPath == "" || cleanPath == workspace.ContextLinkName() {
		entries = append(entries, files.Entry{
			Path:       workspace.ContextLinkName(),
			Name:       workspace.ContextLinkName(),
			IsDir:      true,
			Size:       contextInfo.Size(),
			Mode:       uint32(contextInfo.Mode()),
			ModifiedAt: contextInfo.ModTime().UTC().Format(time.RFC3339),
		})
	}
	return contextRoot, entries, ctx.Err()
}

func appendContextEntry(
	ctx context.Context,
	contextRoot, cleanPath, fullPath string,
	entry os.DirEntry,
	walkErr error,
	entries *[]files.Entry,
) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if walkErr != nil {
		return walkErr
	}
	if fullPath == contextRoot {
		return nil
	}
	if entry.Name() == ".git" {
		if entry.IsDir() {
			return filepath.SkipDir
		}
		return nil
	}
	relFromContext, err := filepath.Rel(contextRoot, fullPath)
	if err != nil {
		return err
	}
	relPath := filepath.ToSlash(filepath.Join(workspace.ContextLinkName(), relFromContext))
	if cleanPath != "" && relPath != cleanPath && !strings.HasPrefix(relPath, cleanPath+"/") {
		if entry.IsDir() {
			return filepath.SkipDir
		}
		return nil
	}
	info, err := entry.Info()
	if err != nil {
		return err
	}
	*entries = append(*entries, files.Entry{Path: relPath, Name: entry.Name(), IsDir: entry.IsDir(),
		Size: info.Size(), Mode: uint32(info.Mode()), ModifiedAt: info.ModTime().UTC().Format(time.RFC3339)})
	return ctx.Err()
}

func contextLinkFallbackEntry(linkPath string, cleanPath string) []files.Entry {
	if cleanPath != "" && cleanPath != workspace.ContextLinkName() {
		return nil
	}

	info, err := os.Lstat(linkPath)
	if err != nil {
		return nil
	}
	return []files.Entry{{
		Path:       workspace.ContextLinkName(),
		Name:       workspace.ContextLinkName(),
		IsDir:      false,
		Size:       info.Size(),
		Mode:       uint32(info.Mode()),
		ModifiedAt: info.ModTime().UTC().Format(time.RFC3339),
	}}
}
