package sandbox

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/preferences"
	"yishan/apps/cli/internal/sandbox/netproxy"
)

// sandboxExec is macOS's program that runs a command in a Seatbelt sandbox.
const sandboxExec = "/usr/bin/sandbox-exec"

// probeTimeout bounds the check that the sandbox starts.
const probeTimeout = 10 * time.Second

// Store keeps the recorded writes.
type Store interface {
	// Add merges writes into the ones of the same chat or run, folder and program.
	Add(ctx context.Context, writes []Write) error
	List(ctx context.Context, params ListWritesParams) ([]Write, error)
	Clear(ctx context.Context, projectID string) error
	// Dismiss marks the blocked writes of a session into folder as seen.
	Dismiss(ctx context.Context, sessionID, folder string) error
}

// Deps are what the service needs.
type Deps struct {
	Preferences preferences.Store
	Store       Store
	DomainStore DomainStore
	// OnBlocked is told after a chat or run was refused domains; may be nil.
	OnBlocked func(DomainsBlocked)
	// OnWritesBlocked is told after blocked writes of a chat or run were
	// saved; may be nil.
	OnWritesBlocked func(WritesBlocked)
	// HooksDir returns the folder Git runs a checkout's hooks from.
	HooksDir func(ctx context.Context, root string) (string, error)
	// ContextLinkName is the link to the project's context folder in a workspace.
	ContextLinkName string
	// Folders are writable for every process; nil means defaultFolders.
	Folders []string
	// ShellDir holds the shells of the agent sessions in the daemon, and the
	// SSH configuration of the network limits; empty leaves their commands
	// without a sandbox. Nothing else may be in it.
	ShellDir string
	// SSHCommand returns the core.sshCommand Git has for a checkout, or "".
	SSHCommand func(ctx context.Context, root string) (string, error)
	// ConnectCommand starts the program that connects SSH through the proxy
	// (netproxy.Connect), given a host and a port. Without it SSH is not.
	ConnectCommand []string
}

// Service starts commands in the sandbox, and keeps the writes and domains it
// reports.
type Service struct {
	deps     Deps
	recorder *recorder
	proxy    *netproxy.Proxy
	domains  *domainRecorder

	sshConfigMu sync.Mutex
}

// NewService builds the service.
func NewService(deps Deps) *Service {
	if deps.Folders == nil {
		deps.Folders = defaultFolders()
	}
	if deps.ShellDir != "" { // what an earlier daemon left
		if err := os.RemoveAll(deps.ShellDir); err != nil {
			log.Warn().Err(err).Msg("sandbox: remove old shells")
		}
	}
	return &Service{
		deps: deps, recorder: newRecorder(deps.Store, deps.OnWritesBlocked), proxy: netproxy.New(os.Getenv),
		domains: newDomainRecorder(deps.DomainStore, deps.OnBlocked),
	}
}

// Close ends the network connections, stops reading the system log and saves
// what was read.
func (s *Service) Close() {
	s.proxy.Close()
	s.domains.flush(context.Background())
	s.recorder.close()
}

func supported() bool {
	if runtime.GOOS != "darwin" {
		return false
	}
	_, err := exec.LookPath(sandboxExec)
	return err == nil
}

// Status reports whether this computer can run the sandbox.
func (s *Service) Status(context.Context) (Status, error) {
	if s == nil {
		return Status{}, errUnavailable
	}
	return Status{Supported: supported()}, nil
}

// ListWrites returns the recorded writes, the latest first.
func (s *Service) ListWrites(ctx context.Context, params ListWritesParams) (ListWritesResult, error) {
	if s == nil || s.deps.Store == nil {
		return ListWritesResult{}, errUnavailable
	}
	s.recorder.flush(ctx)
	writes, err := s.deps.Store.List(ctx, params)
	if err != nil {
		return ListWritesResult{}, err
	}
	for i := range writes {
		writes[i].CanAllow = canAllow(writes[i].Folder)
	}
	return ListWritesResult{Writes: writes}, nil
}

// ClearWrites forgets the recorded writes.
func (s *Service) ClearWrites(ctx context.Context, params ListWritesParams) error {
	if s == nil || s.deps.Store == nil {
		return errUnavailable
	}
	s.recorder.flush(ctx)
	return s.deps.Store.Clear(ctx, params.ProjectID)
}

// DismissWrite notes that the user has seen a blocked folder in a chat.
func (s *Service) DismissWrite(ctx context.Context, params DismissWriteParams) error {
	if s == nil || s.deps.Store == nil {
		return errUnavailable
	}
	s.recorder.flush(ctx)
	return s.deps.Store.Dismiss(ctx, params.SessionID, params.Folder)
}

// canAllow keeps one click from opening the whole home folder, and from
// offering a hooks folder, which stays blocked anyway.
func canAllow(folder string) bool {
	if strings.Contains(folder+"/", "/.git/hooks/") {
		return false
	}
	for _, protected := range []string{homeFolder(), "/System", "/Library"} {
		if protected != "" && isWithin(protected, folder) {
			return false
		}
	}
	return true
}

func homeFolder() string {
	home, err := expandHome("~")
	if err != nil {
		return ""
	}
	if real, err := filepath.EvalSymlinks(home); err == nil {
		return real
	}
	return home
}
