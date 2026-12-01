package cmd

import (
	"database/sql"

	"github.com/spf13/cobra"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
)

var taskCmd = &cobra.Command{
	Use:   "task",
	Short: "Manage local tasks",
}

func openLocalTaskDatabase() (*sql.DB, error) {
	dataDir, err := config.ResolveAccountDataDir(appConfig.ConfigPath)
	if err != nil {
		return nil, err
	}
	database, err := sqlite.Open(dataDir)
	if err != nil {
		return nil, err
	}
	if err := sqlite.Migrate(database); err != nil {
		_ = database.Close()
		return nil, err
	}
	return database, nil
}

func init() {
	rootCmd.AddCommand(taskCmd)
}
