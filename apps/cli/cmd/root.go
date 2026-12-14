package cmd

import (
	"strings"

	"github.com/rs/zerolog/log"
	"github.com/spf13/cobra"
	"github.com/spf13/viper"

	"yishan/apps/cli/cmd/auth"
	"yishan/apps/cli/cmd/automation"
	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/daemon"
	"yishan/apps/cli/cmd/mcp"
	"yishan/apps/cli/cmd/memory"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/cmd/setup"
	"yishan/apps/cli/cmd/task"
	"yishan/apps/cli/cmd/terminal"
	"yishan/apps/cli/cmd/upgrade"
	"yishan/apps/cli/cmd/workspace"
	"yishan/apps/cli/internal/platform/logging"
)

// Execute builds the yishan command tree and runs it.
func Execute() error {
	deps := cmdutil.NewDeps()
	cobra.OnInitialize(func() { initConfig(deps) })
	return newRootCommand(deps).Execute()
}

// ClassifyError maps a command error to a short machine-readable code.
func ClassifyError(err error) string {
	return cmdutil.ClassifyError(err)
}

// newRootCommand builds the yishan command with every command group.
func newRootCommand(deps *cmdutil.Deps) *cobra.Command {
	command := &cobra.Command{
		Use:   "yishan",
		Short: "Yishan CLI",
		Long:  "Yishan CLI is a command-line tool for local developer workflows.",
		RunE: func(_ *cobra.Command, _ []string) error {
			log.Debug().Str("log_level", log.Logger.GetLevel().String()).Msg("yishan CLI is running")
			return nil
		},
	}
	registerRootFlags(command, deps)
	command.AddCommand(
		task.NewCommand(deps), automation.NewCommand(deps), memory.NewCommand(deps), workspace.NewCommand(deps),
		daemon.NewCommand(deps),
		mcp.NewCommand(), terminal.NewCommand(), setup.NewCommand(), upgrade.NewCommand(deps),
	)
	command.AddCommand(auth.NewCommands(deps)...)
	command.AddCommand(
		newVersionCommand(), newHealthCommand(deps), newWhoamiCommand(deps), newProjectCommand(),
		newSelfUpdateCommand(), newClaudeStatusLineCommand(), newNetworkProxyConnectCommand(),
	)
	return command
}

// registerRootFlags adds the global flags and binds them to the config.
func registerRootFlags(command *cobra.Command, deps *cmdutil.Deps) {
	flags := command.PersistentFlags()
	flags.StringVar(&deps.ConfigFile, "config", "",
		"credential file (default: cloud/credential.yaml in the Yishan home)")
	flags.String("log-level", "", "log level (debug, info, warn, error)")
	flags.String("log-format", "", "log format (pretty, json)")
	flags.StringP("output", "o", "default", "output format (default, json)")
	flags.String("api-base-url", "https://api.yishan.io", "API service base URL")
	flags.String("api-token", "", "API access token (Bearer)")
	cobra.CheckErr(viper.BindPFlag("log_level", flags.Lookup("log-level")))
	cobra.CheckErr(viper.BindPFlag("log_format", flags.Lookup("log-format")))
	cobra.CheckErr(viper.BindPFlag("output", flags.Lookup("output")))
	cobra.CheckErr(viper.BindPFlag("api_base_url", flags.Lookup("api-base-url")))
	cobra.CheckErr(viper.BindPFlag("api_token", flags.Lookup("api-token")))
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
