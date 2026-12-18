package sandbox

import (
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/sandbox/netproxy"
)

// Launch is one command to start.
type Launch struct {
	Owner Owner
	// WorkspacePath is the checkout or folder the command works in.
	WorkspacePath string
	// ReadOnly keeps the command from writing anywhere but the temporary
	// folders and caches, its workspace included, whatever the user's write
	// limits are.
	ReadOnly bool
	Binary   string
	Args     []string
	// Env is the environment the command will have; nil is the daemon's.
	Env []string
	// ProgramName replaces the file name of Binary in the recorded writes.
	ProgramName string
	// Folders and Prefixes are what the program itself needs to write, and
	// Domains the ones it needs to reach.
	Folders, Prefixes, Domains []string
	// OwnSandbox is whether the user turned on a sandbox the program brings
	// along. macOS cannot run one sandbox inside another.
	OwnSandbox bool
	// LimitArgs returns the arguments added when the command runs in the
	// sandbox. They turn the program's own sandbox off and tell it about what
	// is blocked. It may be nil.
	LimitArgs func(Limits) ([]string, error)
}

// Limits is what a command's sandbox blocks.
type Limits struct{ Writes, Network bool }

// Command is what to start for a Launch.
type Command struct {
	Binary string
	Args   []string
	// Env is added to the environment; its values win.
	Env []string
	// Notice tells the user why writes or domains are not recorded; usually
	// empty.
	Notice  string
	release func()
	// Changed reports whether the limits differ from the ones prepared; nil
	// when they cannot.
	Changed func(ctx context.Context) bool
	// Blocked returns the folders the command was refused, as a summary; nil
	// when it is not limited.
	Blocked func(ctx context.Context) string
}

// LimitsChanged reports whether the user changed what the command's sandbox
// applies since it was prepared. macOS keeps the rules a process started
// with, so the process must start again to get the new ones. Allowed domains
// do not count: the proxy reads them for every connection.
func (c Command) LimitsChanged(ctx context.Context) bool {
	return c.Changed != nil && c.Changed(ctx)
}

// BlockedWrites says which folders the command's processes were refused,
// after they are gone; empty when none. It is for a run nobody watches.
func (c Command) BlockedWrites(ctx context.Context) string {
	if c.Blocked == nil {
		return ""
	}
	return c.Blocked(ctx)
}

// Release ends the command's recording and its network access, once its
// process is gone.
func (c Command) Release() {
	if c.release != nil {
		c.release()
	}
}

const ownSandboxNotice = "Writes outside the workspace are not recorded: the agent's own sandbox is on, " +
	"and macOS cannot run both."

// Prepare wraps a command as the user's settings say. It is called for every
// start, so a changed setting applies to the next one. It fails when
// something the user wants blocked cannot be; when something cannot be
// recorded, the command runs without that, and Notice says so.
func (s *Service) Prepare(ctx context.Context, launch Launch) (Command, error) {
	if s == nil {
		return Command{Binary: launch.Binary, Args: launch.Args}, nil
	}
	policy, err := loadPolicy(ctx, s.deps.Preferences, launch.Owner.ProjectID)
	if err != nil {
		return Command{}, err
	}
	var notices []string
	client, env, err := s.prepareNetwork(ctx, launch, policy.network.mode)
	if err != nil {
		if policy.network.mode == ModeEnforce || ctx.Err() != nil {
			return Command{}, err
		}
		notices = append(notices, domainsNotRecorded(launch.Owner, err))
	}
	command, err := s.prepareRules(ctx, launch, policy)
	if err != nil {
		client.Close()
		return Command{}, err
	}
	if command.Notice != "" {
		notices = append(notices, command.Notice)
	}
	endRecording := command.release
	command.Env, command.Notice = env, strings.Join(notices, "\n")
	started := policy.startKey()
	command.Changed = func(ctx context.Context) bool { return s.limitsChanged(ctx, launch.Owner.ProjectID, started) }
	if policy.write.mode == ModeEnforce {
		command.Blocked = func(ctx context.Context) string { return s.BlockedWrites(ctx, launch.Owner.SessionID) }
	}
	command.release = func() {
		client.Close()
		if endRecording != nil {
			endRecording()
		}
	}
	return command, nil
}

// prepareNetwork opens the launch's access to the proxy; without a network
// setting there is none, and the client is nil.
func (s *Service) prepareNetwork(ctx context.Context, launch Launch, mode Mode) (*netproxy.Client, []string, error) {
	if mode == ModeOff {
		return nil, nil, nil
	}
	client, err := s.openNetwork(launch.Owner, launch.Domains)
	if err != nil {
		return nil, nil, fmt.Errorf("prepare the network limits: %w", err)
	}
	env, err := s.networkEnv(ctx, launch, client)
	if err != nil {
		client.Close()
		return nil, nil, err
	}
	return client, env, nil
}

// prepareRules runs the launch in the sandbox when a limit or the record of
// the writes needs it.
func (s *Service) prepareRules(ctx context.Context, launch Launch, policy policy) (Command, error) {
	localNetwork := policy.network.mode == ModeEnforce
	var notice string
	if policy.write.mode == ModeRecord {
		if launch.OwnSandbox && !localNetwork {
			notice = ownSandboxNotice
		} else {
			command, err := s.wrap(ctx, launch, policy.write, localNetwork)
			if err == nil || ctx.Err() != nil {
				return command, err
			}
			notice = writesNotRecorded(launch.Owner, err)
		}
		policy.write.mode = ModeOff
	}
	if policy.write.mode == ModeOff && !localNetwork {
		return Command{Binary: launch.Binary, Args: launch.Args, Notice: notice}, nil
	}
	command, err := s.wrap(ctx, launch, policy.write, localNetwork)
	command.Notice = notice
	return command, err
}

func writesNotRecorded(owner Owner, reason error) string {
	log.Warn().Err(reason).Str("sessionId", owner.SessionID).Msg("sandbox: not recording writes")
	return "Writes outside the workspace are not recorded: " + reason.Error()
}

func domainsNotRecorded(owner Owner, reason error) string {
	log.Warn().Err(reason).Str("sessionId", owner.SessionID).Msg("sandbox: not recording domains")
	return "The domains the agent reaches are not recorded: " + reason.Error()
}

// wrap runs the launch in the sandbox, after a check that it starts.
func (s *Service) wrap(ctx context.Context, launch Launch, write writePolicy, localNetwork bool) (Command, error) {
	tag := tagPrefix + uuid.NewString()
	args, err := s.sandboxArgs(ctx, launch, write, localNetwork, tag)
	if err != nil {
		return Command{}, err
	}
	var limitArgs []string
	if launch.LimitArgs != nil {
		limitArgs, err = launch.LimitArgs(Limits{Writes: write.mode == ModeEnforce, Network: localNetwork})
		if err != nil {
			return Command{}, err
		}
	}
	command := Command{
		Binary: sandboxExec,
		Args:   append(append(append(args, launch.Binary), launch.Args...), limitArgs...),
	}
	if write.mode != ModeOff {
		command.release = s.recorder.track(ctx, tag, launch)
	}
	return command, nil
}

// sandboxArgs returns the sandbox-exec arguments of a launch's limits, after
// a check that they apply.
func (s *Service) sandboxArgs(
	ctx context.Context, launch Launch, write writePolicy, localNetwork bool, tag string,
) ([]string, error) {
	if !supported() {
		return nil, errors.New("the sandbox needs macOS")
	}
	rules := profile{mode: ModeOff}
	if write.mode != ModeOff {
		var err error
		if rules, err = s.profile(ctx, launch, write, tag); err != nil {
			return nil, fmt.Errorf("prepare the write sandbox: %w", err)
		}
	}
	rules.localNetwork = localNetwork
	args := rules.args()
	return args, probe(ctx, args)
}

// profile is the write rules of a launch, whose events carry tag.
func (s *Service) profile(ctx context.Context, launch Launch, policy writePolicy, tag string) (profile, error) {
	var allow, deny []string
	if !launch.ReadOnly {
		var err error
		if allow, deny, err = s.workspaceRules(ctx, launch.WorkspacePath); err != nil {
			return profile{}, err
		}
	}
	rules := profile{mode: policy.mode, tag: tag}
	allow = append(append(append(allow, s.deps.Folders...), launch.Folders...), policy.folders...)
	var err error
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
		return fmt.Errorf("the sandbox did not start: %w: %s", err, strings.TrimSpace(string(output)))
	}
	return nil
}
