package cmd

import (
	"strings"

	"github.com/rs/zerolog/log"
	"github.com/spf13/cobra"
	"github.com/spf13/viper"

	"yishan/apps/cli/cmd/auth"
	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/daemon"
	"yishan/apps/cli/cmd/mcp"
	"yishan/apps/cli/cmd/memory"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/cmd/task"
	"yishan/apps/cli/cmd/terminal"
	"yishan/apps/cli/cmd/workspace"
	"yishan/apps/cli/internal/platform/logging"
)

// deps is shared by the commands still registered in init; it goes away once
// every group is built by a constructor.
var deps = cmdutil.NewDeps()

var rootCmd = &cobra.Command{
	Use:   "yishan",
	Short: "Yishan CLI",
	Long:  "Yishan CLI is a command-line tool for local developer workflows.",
	RunE: func(_ *cobra.Command, _ []string) error {
		log.Debug().Str("log_level", log.Logger.GetLevel().String()).Msg("yishan CLI is running")
		return nil
	},
}

func Execute() error {
	return rootCmd.Execute()
}

// ClassifyError maps a command error to a short machine-readable code.
func ClassifyError(err error) string {
	return cmdutil.ClassifyError(err)
}

func init() {
	cobra.OnInitialize(func() { initConfig(deps) })
	rootCmd.AddCommand(task.NewCommand(deps), memory.NewCommand(deps), workspace.NewCommand(deps), daemon.NewCommand(deps))
	rootCmd.AddCommand(auth.NewCommands(deps)...)
	rootCmd.AddCommand(mcp.NewCommand(), terminal.NewCommand())

	rootCmd.PersistentFlags().
		StringVar(&deps.ConfigFile, "config", "", "credential file (default: cloud/credential.yaml in the Yishan home)")
	rootCmd.PersistentFlags().String("log-level", "", "log level (debug, info, warn, error)")
	rootCmd.PersistentFlags().String("log-format", "", "log format (pretty, json)")
	rootCmd.PersistentFlags().StringP("output", "o", "default", "output format (default, json)")
	rootCmd.PersistentFlags().String("api-base-url", "https://api.yishan.io", "API service base URL")
	rootCmd.PersistentFlags().String("api-token", "", "API access token (Bearer)")
	cobra.CheckErr(viper.BindPFlag("log_level", rootCmd.PersistentFlags().Lookup("log-level")))
	cobra.CheckErr(viper.BindPFlag("log_format", rootCmd.PersistentFlags().Lookup("log-format")))
	cobra.CheckErr(viper.BindPFlag("output", rootCmd.PersistentFlags().Lookup("output")))
	cobra.CheckErr(viper.BindPFlag("api_base_url", rootCmd.PersistentFlags().Lookup("api-base-url")))
	cobra.CheckErr(viper.BindPFlag("api_token", rootCmd.PersistentFlags().Lookup("api-token")))
}

func initConfig(deps *cmdutil.Deps) {
	viper.SetEnvPrefix("YISHAN")
	viper.SetEnvKeyReplacer(strings.NewReplacer("-", "_"))
	viper.AutomaticEnv()
	viper.SetDefault("log_level", "info")
	viper.SetDefault("log_format", logging.FormatPretty)
	viper.SetDefault("output", "default")
	viper.SetDefault("daemon_relay_enabled", true)
	viper.SetDefault("daemon_relay_url", "https://relay.yishan.io")

	if err := deps.ConfigureLogger(viper.GetString("log_level"), viper.GetString("log_format")); err != nil {
		cobra.CheckErr(err)
	}

	cobra.CheckErr(deps.ReadConfig())

	if err := deps.ConfigureLogger(deps.Config.LogLevel, deps.Config.LogFormat); err != nil {
		cobra.CheckErr(err)
	}

	if err := output.SetFormat(viper.GetString("output")); err != nil {
		cobra.CheckErr(err)
	}

	if used := viper.ConfigFileUsed(); used != "" {
		log.Debug().Str("file", used).Msg("using config file")
	}
}
