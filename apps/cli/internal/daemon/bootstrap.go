package daemon

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"
	"yishan/apps/cli/internal/daemon/app"

	"yishan/apps/cli/internal/account"
	hook "yishan/apps/cli/internal/agent/hook"
	pihome "yishan/apps/cli/internal/agent/pi/home"
	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/nativeagent"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/platform/version"
	"yishan/apps/cli/internal/rpc/relay"
)

func bootstrapDaemon(cfg RunConfig, statePath string, runtime *account.Session) (*daemonRuntime, error) {
	if err := checkNotAlreadyRunning(statePath); err != nil {
		return nil, err
	}

	listener, actualAddr, actualPort, err := bindListener(cfg)
	if err != nil {
		return nil, err
	}

	daemonID, err := resolveDaemonID(statePath)
	if err != nil {
		_ = listener.Close() // listener is not owned by a daemon runtime yet
		return nil, err
	}

	// Resolve (and backfill) the active account before the account data dir is
	// derived, so db/memory/settings open under accounts/<userId>/. A running
	// daemon only re-resolves on restart; token syncs update credential.yaml
	// but open handles stay on the boot-time account.
	credentialPath := filepath.Join(filepath.Dir(statePath), "credential.yaml")
	account.EnsureUserID(runtime, credentialPath)
	if runtime != nil {
		runtime.SetDataAccount(config.ReadUserIDFromConfig(credentialPath))
	}
	if err := switchToAccountLog(&cfg, credentialPath); err != nil {
		_ = listener.Close() // listener is not owned by a daemon runtime yet
		return nil, fmt.Errorf("switch daemon runtime log file: %w", err)
	}

	application, relayStatus, err := buildHandler(
		cfg,
		statePath,
		runtime,
		daemonID,
		resolveDaemonWSEndpoint(listener.Addr()),
	)
	if err != nil {
		_ = listener.Close() // listener is not owned by a daemon runtime yet
		return nil, err
	}

	server := buildHTTPServer(application, daemonID, relayStatus)

	return &daemonRuntime{
		listener:    listener,
		actualAddr:  actualAddr,
		actualPort:  actualPort,
		daemonID:    daemonID,
		application: application,
		relayStatus: relayStatus,
		server:      server,
		statePath:   statePath,
	}, nil
}

func checkNotAlreadyRunning(statePath string) error {
	state, err := daemonruntime.LoadState(statePath)
	if err == nil {
		return fmt.Errorf("daemon already running at %s (pid %d)",
			net.JoinHostPort(state.Host, strconv.Itoa(state.Port)), state.PID)
	}
	if !os.IsNotExist(err) {
		return fmt.Errorf("load daemon state: %w", err)
	}
	return nil
}

func bindListener(cfg RunConfig) (net.Listener, string, int, error) {
	listener, err := net.Listen("tcp", net.JoinHostPort(cfg.Host, strconv.Itoa(cfg.Port)))
	if err != nil {
		return nil, "", 0, fmt.Errorf("listen daemon server: %w", err)
	}
	tcpAddr, ok := listener.Addr().(*net.TCPAddr)
	if !ok {
		listener.Close()
		return nil, "", 0, fmt.Errorf("unexpected listener address type %T", listener.Addr())
	}
	return listener, net.JoinHostPort(cfg.Host, strconv.Itoa(tcpAddr.Port)), tcpAddr.Port, nil
}

func resolveDaemonID(statePath string) (string, error) {
	daemonIDPath := filepath.Join(filepath.Dir(statePath), daemonIDFileName)
	daemonID, err := ensureDaemonID(daemonIDPath)
	if err != nil {
		return "", fmt.Errorf("ensure daemon id: %w", err)
	}
	return daemonID, nil
}

// buildHandler composes the account-scoped service graph (Bootstrap) and
// returns the composed application. envDir stays env-root scoped (e.g. the token-usage
// pricing cache); dataDir is the per-account data dir.
func buildHandler(
	cfg RunConfig,
	statePath string,
	runtime *account.Session,
	daemonID string,
	daemonWSEndpoint string,
) (*app.App, *relay.Status, error) {
	envDir := filepath.Dir(statePath)
	credentialPath := filepath.Join(envDir, "credential.yaml")
	dataDir, err := config.ResolveAccountDataDir(credentialPath)
	if err != nil {
		return nil, nil, err
	}

	appCfg, err := nativeAgentConfig()
	if err != nil {
		return nil, nil, err
	}
	if appCfg.Memory, err = memoryDirsFor(filepath.Base(envDir), dataDir); err != nil {
		return nil, nil, err
	}
	database, err := initLocalDatabase(dataDir)
	if err != nil {
		return nil, nil, err
	}

	appCfg.Session, appCfg.NodeID, appCfg.WSEndpoint = runtime, daemonID, daemonWSEndpoint
	appCfg.LogFilePath, appCfg.AgentStderr = cfg.LogFilePath, cfg.LogFileWriter
	appCfg.Database, appCfg.EnvDir, appCfg.DataDir = database, envDir, dataDir
	appCfg.RelayEnabled, appCfg.RelayURL, appCfg.RelayToken = cfg.RelayEnabled, cfg.RelayURL, cfg.RelayToken
	application, err := app.Bootstrap(appCfg)
	if err != nil {
		_ = database.Close() // cleanup after failed daemon bootstrap
		return nil, nil, err
	}

	return application, application.Relay().Status(), nil
}

// sharedMemoryProfile is the profile that keeps the project memory in the
// context directories, which every profile shares.
const sharedMemoryProfile = "default"

// memoryDirsFor places the memory of a profile's account: user and org memory
// live in the account's memory directory in every profile. The shared profile
// keeps project memory in the context directories and migrates the 0.27 user
// memory directory; other profiles get project directories of their own, so a
// development daemon never changes the shared memory.
func memoryDirsFor(profile, dataDir string) (app.MemoryDirs, error) {
	accountMemory := filepath.Join(dataDir, "memory")
	dirs := app.MemoryDirs{User: filepath.Join(accountMemory, "user"), Orgs: filepath.Join(accountMemory, "orgs")}
	if profile != sharedMemoryProfile {
		dirs.Projects = filepath.Join(accountMemory, "projects")
		return dirs, nil
	}
	yishanHome, err := config.HomeDir()
	if err != nil {
		return app.MemoryDirs{}, err
	}
	dirs.Legacy = filepath.Join(yishanHome, "memory")
	return dirs, nil
}

// nativeAgentConfig sets the Yishan agent's part of the app config: its home,
// the managed pi home's auth.json, whose credentials the agent copies on its
// first start, and where its credential key lives.
func nativeAgentConfig() (app.Config, error) {
	agentHome, err := nativeagent.HomeDir()
	if err != nil {
		return app.Config{}, err
	}
	piAgentDir, err := pihome.ManagedPiAgentDir()
	if err != nil {
		return app.Config{}, err
	}
	keyring, err := agentCredentialKeyring()
	if err != nil {
		return app.Config{}, err
	}
	return app.Config{
		AgentHome:              agentHome,
		AgentCredentialImport:  filepath.Join(piAgentDir, "auth.json"),
		AgentModelNetwork:      true,
		AgentCredentialKeyring: keyring,
	}, nil
}

func initLocalDatabase(dataDir string) (*sql.DB, error) {
	database, err := sqlite.Open(dataDir)
	if err != nil {
		return nil, fmt.Errorf("open local database: %w", err)
	}
	if err := sqlite.Migrate(database); err != nil {
		_ = database.Close() // cleanup after failed migration
		return nil, fmt.Errorf("migrate local database: %w", err)
	}
	return database, nil
}

func buildHTTPServer(application *app.App, daemonID string, relayStatus *relay.Status) *http.Server {
	mux := http.NewServeMux()
	mux.Handle("/ws", application.RPCServer())
	mux.HandleFunc(hook.IngestPath, application.ServeAgentHook)
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status":   "running",
			"version":  version.Version,
			"daemonId": daemonID,
			"relay":    relayStatus.Snapshot(),
		})
	})
	return &http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second}
}

func resolveDaemonWSEndpoint(listenerAddr net.Addr) string {
	tcpAddr, ok := listenerAddr.(*net.TCPAddr)
	if !ok || tcpAddr.Port <= 0 {
		return ""
	}
	endpointHost := resolveDaemonWSEndpointHost(tcpAddr.IP)
	if endpointHost == "" {
		return ""
	}
	return "ws://" + net.JoinHostPort(endpointHost, strconv.Itoa(tcpAddr.Port)) + "/ws"
}

func resolveDaemonWSEndpointHost(listenerIP net.IP) string {
	if listenerIP.To4() != nil && (listenerIP.IsLoopback() || listenerIP.IsUnspecified()) {
		return "127.0.0.1"
	}
	if listenerIP.To16() != nil && (listenerIP.IsLoopback() || listenerIP.IsUnspecified()) {
		return "::1"
	}
	return ""
}
