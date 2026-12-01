package service

import (
	"context"
	"strings"
	"testing"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/workspace"
)

func TestFinalizeLocalCreate_RefreshesOnlyAfterSuccessfulPersistence(t *testing.T) {
	for _, fail := range []bool{true, false} {
		name := "success"
		if fail {
			name = "failure"
		}
		t.Run(name, func(t *testing.T) { testFinalizeLocalCreate(t, fail) })
	}
}

func testFinalizeLocalCreate(t *testing.T, fail bool) {
	t.Helper()
	ctx := context.Background()
	db := openMigratedTestDB(t)
	store := workspacestore.NewWorkspaceStore(db)
	refreshes := 0
	svc := NewService(Deps{Store: workspacestore.NewWorkspaceStore(db), WorkspaceAvailabilityChanged: func() {
		row, err := store.Get(ctx, "workspace-1")
		if err != nil || row.Status != "active" {
			t.Fatalf("availability changed before persistence finalized: status %q, err %v", row.Status, err)
		}
		refreshes++
	}})
	plan := workspace.CreatePlan{WorkspaceID: "workspace-1", Registration: &workspace.Registration{
		ID:             "workspace-1",
		NodeID:         "node-local",
		OrganizationID: "org-1",
		ProjectID:      "proj-1",
		Kind:           workspace.KindWorktree,
	}}
	if err := svc.PersistPlan(ctx, plan); err != nil {
		t.Fatal(err)
	}
	if fail {
		if _, err := db.Exec(`CREATE TRIGGER fail_finalize BEFORE UPDATE ON workspaces
			BEGIN SELECT RAISE(ABORT, 'finalize failed'); END`); err != nil {
			t.Fatal(err)
		}
	}
	err := svc.finalizeLocalCreate(ctx, plan, workspace.Workspace{ID: plan.WorkspaceID, Path: t.TempDir()})
	if fail {
		if err == nil || !strings.Contains(err.Error(), "finalize failed") || refreshes != 0 {
			t.Fatalf("failed finalization: err = %v, refreshes = %d", err, refreshes)
		}
	} else if err != nil || refreshes != 1 {
		t.Fatalf("successful finalization: err = %v, refreshes = %d", err, refreshes)
	}
}
