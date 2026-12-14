package sandbox

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/preferences"
)

// sandboxExec is macOS's program that runs a command in a Seatbelt sandbox.
const sandboxExec = "/usr/bin/sandbox-exec"

// probeTimeout bounds the check that the sandbox starts.
const probeTimeout = 10 * time.Second

// Store keeps the recorded writes.
type Store interface {
	// Add merges writes into the ones of the same chat or run, folder and program.
	Add(ctx context.Context, writes []Write) error
	List(ctx context.Context, projectID string) ([]Write, error)
	Clear(ctx context.Context, projectID string) error
}

// Deps are what the service needs.
type Deps struct {
	Preferences preferences.Store
	Store       Store
	// HooksDir returns the folder Git runs a checkout's hooks from.
	HooksDir func(ctx context.Context, root string) (string, error)
	// ContextLinkName is the link to the project's context folder in a workspace.
	ContextLinkName string
	// Folders are writable for every process; nil means defaultFolders.
	Folders []string
	// ShellDir holds the shells of the agent sessions in the daemon; empty
	// leaves their commands without a sandbox. Nothing else may be in it.
	ShellDir string
}

// Service starts commands in the sandbox and keeps the writes it reports.
type Service struct {
	deps     Deps
	recorder *recorder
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
	return &Service{deps: deps, recorder: newRecorder(deps.Store)}
}

// Close stops reading the system log and saves what was read.
func (s *Service) Close() {
	s.recorder.close()
}

// Launch is one command to start.
type Launch struct {
	Owner Owner
	// WorkspacePath is the checkout or folder the command works in.
	WorkspacePath string
	Binary        string
	Args          []string
	// ProgramName replaces the file name of Binary in the recorded writes.
	ProgramName string
	// Folders and Prefixes are what the program itself needs to write.
	Folders, Prefixes []string
	// OwnSandbox is whether the user turned on a sandbox the program brings
	// along. macOS cannot run one sandbox inside another.
	OwnSandbox bool
	// RecordArgs and EnforceArgs are added in that mode. They turn the
	// program's own sandbox off; EnforceArgs also tell it about the limits.
	RecordArgs, EnforceArgs []string
}

// Command is what to start for a Launch.
type Command struct {
	Binary string
	Args   []string
	// Notice tells the user why a recording sandbox is not used; usually empty.
	Notice  string
	release func()
}

// Release ends the command's recording, once its process is gone.
func (c Command) Release() {
	if c.release != nil {
		c.release()
	}
}

// Prepare wraps a command as the user's settings say. It is called for every
// start, so a changed setting applies to the next one. In enforce mode it
// fails when the sandbox cannot start; in record mode the command then runs
// without it, and Notice says so.
func (s *Service) Prepare(ctx context.Context, launch Launch) (Command, error) {
	plain := Command{Binary: launch.Binary, Args: launch.Args}
	if s == nil {
		return plain, nil
	}
	policy, err := loadPolicy(ctx, s.deps.Preferences, launch.Owner.ProjectID)
	if err != nil {
		return Command{}, err
	}
	switch policy.write.mode {
	case ModeEnforce:
		return s.wrap(ctx, launch, policy.write)
	case ModeRecord:
		if launch.OwnSandbox {
			plain.Notice = "Writes outside the workspace are not recorded: the agent's own sandbox is on, " +
				"and macOS cannot run both."
			return plain, nil
		}
		wrapped, err := s.wrap(ctx, launch, policy.write)
		if err != nil && ctx.Err() == nil {
			log.Warn().Err(err).Str("sessionId", launch.Owner.SessionID).Msg("sandbox: not recording writes")
			plain.Notice = notRecorded(err)
			return plain, nil
		}
		return wrapped, err
	default:
		return plain, nil
	}
}

func notRecorded(reason error) string {
	return "Writes outside the workspace are not recorded: " + reason.Error()
}

// wrap runs the launch in the sandbox, after a check that it starts.
func (s *Service) wrap(ctx context.Context, launch Launch, policy writePolicy) (Command, error) {
	if !supported() {
		return Command{}, errors.New("the write sandbox needs macOS")
	}
	rules, err := s.profile(ctx, launch, policy, tagPrefix+uuid.NewString())
	if err != nil {
		return Command{}, fmt.Errorf("prepare the write sandbox: %w", err)
	}
	args := rules.args()
	if err := probe(ctx, args); err != nil {
		return Command{}, err
	}
	release := s.recorder.track(ctx, rules.tag, launch)
	modeArgs := launch.RecordArgs
	if policy.mode == ModeEnforce {
		modeArgs = launch.EnforceArgs
	}
	command := append(append(args, launch.Binary), launch.Args...)
	return Command{Binary: sandboxExec, Args: append(command, modeArgs...), release: release}, nil
}

// profile is the rules of a launch, whose events carry tag.
func (s *Service) profile(ctx context.Context, launch Launch, policy writePolicy, tag string) (profile, error) {
	allow, deny, err := s.workspaceRules(ctx, launch.WorkspacePath)
	if err != nil {
		return profile{}, err
	}
	rules := profile{mode: policy.mode, tag: tag}
	allow = append(append(append(allow, s.deps.Folders...), launch.Folders...), policy.folders...)
	if rules.allow, err = realPaths(allow); err != nil {
		return profile{}, err
	}
	if rules.allowPrefixes, err = realPrefixes(launch.Prefixes); err != nil {
		return profile{}, err
	}
	if s.deps.ShellDir != "" {
		deny = append(deny, s.deps.ShellDir)
	}
	rules.deny, err = realPaths(deny)
	return rules, err
}

// probe checks that the rules apply. They cannot when the daemon itself runs
// in a sandbox.
func probe(ctx context.Context, args []string) error {
	ctx, cancel := context.WithTimeout(ctx, probeTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, sandboxExec, append(append([]string{}, args...), "/usr/bin/true")...)
	output, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("the write sandbox did not start: %w: %s", err, strings.TrimSpace(string(output)))
	}
	return nil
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
	writes, err := s.deps.Store.List(ctx, params.ProjectID)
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
