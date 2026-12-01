package service

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/git"
)

func TestBranchLists_ServesCachedListUntilTTL(t *testing.T) {
	var lists branchLists
	if _, ok := lists.get("/repo"); ok {
		t.Fatal("empty cache returned a list")
	}
	want := git.BranchList{Branches: []string{"main"}}
	lists.put("/repo", want)
	got, ok := lists.get("/repo")
	if !ok || len(got.Branches) != 1 || got.Branches[0] != "main" {
		t.Fatalf("cached list = %+v, %v", got, ok)
	}
	lists.entries["/repo"] = branchListEntry{list: want, at: time.Now().Add(-branchListTTL)}
	if _, ok := lists.get("/repo"); ok {
		t.Fatal("expired list was served")
	}
}
