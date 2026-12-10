package cmdutil

import (
	"os"

	"github.com/spf13/viper"

	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/nativeagent/mcptools"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/logging"
	"yishan/apps/cli/internal/platform/version"
)

// ProjectIDEnvKey is set by the daemon in Yishan terminals and agent sessions.
const ProjectIDEnvKey = mcptools.ProjectIDEnvKey

// Deps is the state the root command shares with every command group. The
// root command loads the config before a command runs, so commands read
// these fields when they run, never when they are built.
type Deps struct {
	// ConfigFile is the value of the --config flag.
	ConfigFile string
	// Config is the loaded credential file and settings.
	Config config.Config
	// APIClient is the cloud API client built from Config.
	APIClient *cloudapi.Client
	// DialPersistent opens the persistent daemon connections of workspace
	// creation and the task and memory commands.
	DialPersistent daemonclient.Dialer

	// logFile is the daemon log file writer while the daemon runs in this
	// process.
	logFile *logging.FileWriter
}

// NewDeps returns the dependencies of a CLI run before the config is read.
func NewDeps() *Deps {
	return &Deps{DialPersistent: daemonclient.DialPersistent}
}

// ReadConfig reads the credential file into Config and builds the API client
// from it.
func (deps *Deps) ReadConfig() error {
	if deps.ConfigFile != "" {
		viper.SetConfigFile(deps.ConfigFile)
	} else {
		resolvedConfigPath, err := config.DefaultConfigPath()
		if err != nil {
			return err
		}
		viper.SetConfigFile(resolvedConfigPath)
	}

	if err := viper.ReadInConfig(); err != nil {
		if _, ok := err.(viper.ConfigFileNotFoundError); !ok && !os.IsNotExist(err) {
			return err
		}
	}

	loaded, err := config.Load(viper.GetViper(), deps.ConfigFile)
	if err != nil {
		return err
	}
	deps.Config = loaded
	deps.APIClient = cloudapi.NewRuntimeClient(&deps.Config)
	return nil
}

// ConfigureLogger sets up the global logger, also writing to the daemon log
// file when one is open.
func (deps *Deps) ConfigureLogger(level string, format string) error {
	cfg := logging.Config{
		Level:   level,
		Format:  format,
		Out:     os.Stderr,
		Version: version.Version,
	}
	if deps.logFile != nil {
		cfg.FileOut = deps.logFile
	}
	return logging.Configure(cfg)
}

// ConfigureDaemonLogFile opens (or re-uses) a rotating log file writer at the
// given path and reconfigures the global logger to also write to it.
func (deps *Deps) ConfigureDaemonLogFile(path string) error {
	if deps.logFile != nil {
		// Already configured (e.g. logger was reconfigured after config load).
		return nil
	}

	fw, err := logging.NewFileWriter(logging.FileWriterConfig{Path: path})
	if err != nil {
		return err
	}
	deps.logFile = fw

	return deps.ConfigureLogger(deps.Config.LogLevel, deps.Config.LogFormat)
}

// CloseDaemonLogFile closes the daemon log file writer if one is open.
func (deps *Deps) CloseDaemonLogFile() {
	if deps.logFile != nil {
		_ = deps.logFile.Close()
		deps.logFile = nil
	}
}
