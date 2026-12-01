package service

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/git"
)

func TestBranchLists_Get(t *testing.T) {
	now := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	lists := branchLists{now: func() time.Time { return now }}

	if _, ok := lists.get("/repo"); ok {
		t.Fatal("empty cache returned a list")
	}
	lists.put("/repo", git.BranchList{Branches: []string{"main"}})

	now = now.Add(branchListTTL - time.Nanosecond)
	got, ok := lists.get("/repo")
	if !ok || len(got.Branches) != 1 || got.Branches[0] != "main" {
		t.Fatalf("list before TTL = %+v, %v", got, ok)
	}
	if _, ok := lists.get("/other"); ok {
		t.Fatal("list for another root was served")
	}

	now = now.Add(time.Nanosecond)
	if _, ok := lists.get("/repo"); ok {
		t.Fatal("list at TTL was served")
	}
	now = now.Add(time.Hour)
	if _, ok := lists.get("/repo"); ok {
		t.Fatal("list after TTL was served")
	}
}
