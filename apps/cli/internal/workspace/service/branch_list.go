package service

import (
	"context"
	"sync"
	"time"

	"yishan/apps/cli/internal/git"
)

const (
	// branchListTTL is how long a branch list answers repeated reads from the
	// branch picker before Git runs again.
	branchListTTL = 30 * time.Second
	// branchFetchTimeout bounds the background fetch after a fresh listing.
	branchFetchTimeout = 30 * time.Second
)

// branchLists caches branch lists per workspace root for branchListTTL.
type branchLists struct {
	mu      sync.Mutex
	entries map[string]branchListEntry
	now     func() time.Time // test seam; nil means time.Now
}

func (b *branchLists) clock() time.Time {
	if b.now != nil {
		return b.now()
	}
	return time.Now()
}

type branchListEntry struct {
	list git.BranchList
	at   time.Time
}

func (b *branchLists) get(root string) (git.BranchList, bool) {
	b.mu.Lock()
	defer b.mu.Unlock()
	entry, ok := b.entries[root]
	if !ok || b.clock().Sub(entry.at) >= branchListTTL {
		return git.BranchList{}, false
	}
	return entry.list, true
}

func (b *branchLists) put(root string, list git.BranchList) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.entries == nil {
		b.entries = make(map[string]branchListEntry)
	}
	b.entries[root] = branchListEntry{list: list, at: b.clock()}
}

// ListBranches serves git.branches. A fresh listing also starts a background
// fetch, so remote branches are current for the next read.
func (s *Service) ListBranches(ctx context.Context, root string) (git.BranchList, error) {
	if list, ok := s.branches.get(root); ok {
		return list, nil
	}
	list, err := s.deps.Git.ListBranches(ctx, root)
	if err != nil {
		return git.BranchList{}, err
	}
	s.branches.put(root, list)
	go s.fetchBranches(root)
	return list, nil
}

func (s *Service) fetchBranches(root string) {
	ctx, cancel := context.WithTimeout(context.Background(), branchFetchTimeout)
	defer cancel()
	_ = s.deps.Git.FetchRef(ctx, root, "")
}
