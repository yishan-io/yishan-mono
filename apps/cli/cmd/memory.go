package cmd

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"github.com/rs/zerolog/log"
	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/platform/config"
)

var memoryCmd = &cobra.Command{
	Use:   "memory",
	Short: "Manage project memory",
	Long:  `Search, reconcile, and manage project memory indexed from .my-context/ files.`,
}

var memoryReconcileCmd = &cobra.Command{
	Use:   "reconcile",
	Short: "Reconcile memory index with disk files",
	Long: `Re-index the memory index from the profile's known workspaces.
Reads the workspace index written by the daemon — no running daemon required.`,
	Example: `  yishan memory reconcile`,
	RunE: func(_ *cobra.Command, _ []string) error {
		db, err := openAndReconcileMemoryDB()
		if err != nil {
			return err
		}
		defer db.Close()
		return output.PrintAny(map[string]string{"status": "reconciled"})
	},
}

var memorySearchCmd = &cobra.Command{
	Use:   "search <query>",
	Short: "Search project memory",
	Long: `Search the FTS5 memory index. Open read-only — run 'yishan memory reconcile' separately to refresh the ` +
		`index.`,
	Example: `  yishan memory search --output json "permission deadlock"
  yishan memory search --output json --scope global "coding style"
  yishan memory search --output json --project-id proj_abc123 "auth"`,
	Args: cobra.ExactArgs(1),
	RunE: func(cobraCmd *cobra.Command, args []string) error {
		db, err := openMemoryForSearch()
		if err != nil {
			return err
		}
		defer db.Close()

		query := args[0]
		projectID, _ := cobraCmd.Flags().GetString("project-id")
		scope, _ := cobraCmd.Flags().GetString("scope")
		limit, _ := cobraCmd.Flags().GetInt("limit")

		results, err := db.SearchMemory(index.SearchInput{
			Query:     query,
			ProjectID: projectID,
			Scope:     scope,
			Limit:     limit,
		})
		if err != nil {
			return err
		}
		if results == nil {
			results = []index.MemorySearchResult{}
		}
		return output.PrintAny(results)
	},
}

// openAndReconcileMemoryDB opens the profile-scoped memory DB, reconciles it
// from the profile's workspace index, then returns the handle for querying.
//
// The workspace data is stored in the profile's SQLite database.
func openAndReconcileMemoryDB() (*index.DB, error) {
	dbPath, err := resolveMemoryDBPath()
	if err != nil {
		return nil, err
	}
	db, err := index.OpenDB(dbPath)
	if err != nil {
		return nil, err
	}
	refs, taskContexts, err := readProfileMemorySources()
	if err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("load profile memory sources: %w", err)
	}
	globalDir, _ := index.GlobalMemoryDir()
	result, err := db.ReconcileWithTaskContexts(refs, globalDir, taskContexts)
	if err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("reconcile memory: %w", err)
	}
	log.Debug().Int("inserted", result.Inserted).Int("updated", result.Updated).
		Int("deleted", result.Deleted).Msg("memory reconciled")
	return db, nil
}

// openMemoryForSearch opens the memory DB read-only for searching.
// It does not reconcile or write to the DB, so it is safe for sandboxed
// environments. If the DB file does not exist, it returns an error prompting
// the user to run 'yishan memory reconcile' first.
func openMemoryForSearch() (*index.DB, error) {
	dbPath, err := resolveMemoryDBPath()
	if err != nil {
		return nil, err
	}

	if _, err := os.Stat(dbPath); err != nil {
		if os.IsNotExist(err) {
			return nil, fmt.Errorf("no memory index found — run 'yishan memory reconcile' first to build the index")
		}
		return nil, fmt.Errorf("check memory database: %w", err)
	}

	db, err := index.OpenReadOnly(dbPath)
	if err != nil {
		return nil, err
	}

	return db, nil
}

// readProfileWorkspaceRefs reads local workspaces for the current profile from SQLite.
// The workspace DB lives in the account data dir, not the env root.
func readProfileWorkspaceRefs() ([]index.WorkspaceRef, error) {
	refs, _, err := readProfileMemorySources()
	return refs, err
}

func readProfileMemorySources() ([]index.WorkspaceRef, []index.TaskContextRef, error) {
	database, err := openLocalTaskDatabase()
	if err != nil {
		return nil, nil, err
	}
	defer database.Close()
	ctx := context.Background()
	workspaces, err := workspacestore.NewWorkspaceStore(database).List(ctx)
	if err != nil {
		return nil, nil, err
	}
	tasks, err := localtaskstore.NewLocalTaskStore(database).List(ctx, localtask.TaskFilter{})
	if err != nil {
		return nil, nil, err
	}
	refs, contextWorkspaces := profileWorkspaceRefs(workspaces)
	taskContexts, err := resolveProfileTaskContexts(tasks, contextWorkspaces)
	return refs, taskContexts, err
}

func profileWorkspaceRefs(workspaces []workspace.Record) ([]index.WorkspaceRef, []localtask.ContextWorkspace) {
	refs := make([]index.WorkspaceRef, 0, len(workspaces))
	contextWorkspaces := make([]localtask.ContextWorkspace, 0, len(workspaces))
	for _, workspace := range workspaces {
		if workspace.LocalPath == "" {
			continue
		}
		refs = append(refs, index.WorkspaceRef{WorktreePath: workspace.LocalPath, ProjectID: workspace.ProjectID})
		contextWorkspaces = append(contextWorkspaces, localtask.ContextWorkspace{
			ProjectID: workspace.ProjectID, WorktreePath: workspace.LocalPath,
		})
	}
	return refs, contextWorkspaces
}

func resolveProfileTaskContexts(
	tasks []localtask.Task,
	workspaces []localtask.ContextWorkspace,
) ([]index.TaskContextRef, error) {
	refs := make([]index.TaskContextRef, 0, len(tasks))
	for _, task := range tasks {
		directory, err := localtask.ResolveTaskContextPath(task, workspaces)
		if errors.Is(err, localtask.ErrContextUnavailable) {
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("resolve Local Task context %q: %w", task.ID, err)
		}
		projectID := ""
		if task.ProjectID != nil {
			projectID = *task.ProjectID
		}
		refs = append(refs, index.TaskContextRef{Directory: directory, TaskID: task.ID,
			TaskTitle: task.Title, ProjectID: projectID})
	}
	return refs, nil
}

func resolveMemoryDBPath() (string, error) {
	dataDir, err := config.ResolveAccountDataDir(appConfig.ConfigPath)
	if err != nil {
		return "", err
	}
	return filepath.Join(dataDir, "memory", "memory.db"), nil
}

func init() {
	memorySearchCmd.Flags().String("project-id", "", "Limit search to a specific project ID")
	memorySearchCmd.Flags().String("scope", "", "Limit to project or global scope")
	memorySearchCmd.Flags().Int("limit", 20, "Maximum number of results")

	memoryCmd.AddCommand(memoryReconcileCmd)
	memoryCmd.AddCommand(memorySearchCmd)

	rootCmd.AddCommand(memoryCmd)
}
