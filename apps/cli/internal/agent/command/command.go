package command

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/platform/shellenv"
)

// ErrBinaryNotFound is returned by ResolveCommand/ResolveCommandWithEnv when
// the agent binary cannot be located on the system. Callers should treat this
// as a configuration issue (agent not installed) and skip gracefully.
var ErrBinaryNotFound = errors.New("agent binary not found in PATH")

// Command holds a bare agent CLI invocation: the binary name, its arguments,
// and any extra environment variables the agent needs for isolated execution.
type Command struct {
	Binary   string
	Args     []string
	ExtraEnv []string
}

// ResolvedCommand extends Command with a fully resolved binary path and the
// augmented environment required for exec. Always use ResolveCommand when
// executing agent CLIs — never exec the bare Binary field directly.
type ResolvedCommand struct {
	Command
	// ResolvedBinary is the absolute path to the executable on disk.
	ResolvedBinary string
	// Env is the augmented environment (daemon env + login-shell PATH additions)
	// that must be set on exec.Cmd.Env so the subprocess inherits the full PATH.
	Env []string
}

// agentSpec describes how to run an agent once, non-interactively, without
// persisting a session in the agent's own history.
type agentSpec struct {
	binary string
	args   func(prompt, model string) []string
	env    func() []string
}

var agentSpecs = map[string]agentSpec{
	"":                 {binary: "opencode", args: openCodeArgs, env: openCodeEnv},
	agentkind.OpenCode: {binary: "opencode", args: openCodeArgs, env: openCodeEnv},
	agentkind.Claude:   {binary: "claude", args: promptArgs([]string{"-p"}, "--no-session-persistence")},
	agentkind.Codex:    {binary: "codex", args: promptArgs([]string{"exec"}, "--ephemeral")},
	agentkind.Pi:       {binary: "pi", args: promptArgs([]string{"-p"}, "--no-session")},
	agentkind.Gemini:   {binary: "gemini", args: promptArgs([]string{"run", "--prompt"})},
	agentkind.Copilot:  {binary: "copilot", args: promptArgs([]string{"run", "--prompt"})},
	agentkind.Cursor:   {binary: "cursor", args: promptArgs([]string{"run", "--prompt"})},
	"cursor-agent":     {binary: "cursor", args: promptArgs([]string{"run", "--prompt"})},
}

// promptArgs builds `<promptFlags...> <prompt> --model <model> <trailing...>`,
// leaving out the prompt and model parts when they are empty.
func promptArgs(promptFlags []string, trailing ...string) func(prompt, model string) []string {
	return func(prompt, model string) []string {
		var args []string
		if prompt != "" {
			args = append(append(args, promptFlags...), prompt)
		}
		if model != "" {
			args = append(args, "--model", model)
		}
		return append(args, trailing...)
	}
}

func openCodeArgs(prompt, model string) []string {
	var args []string
	if model != "" {
		args = append(args, "-m", model)
	}
	if prompt != "" {
		args = append(args, "run", prompt)
	}
	return args
}

// openCodeEnv points OPENCODE_DB at a throwaway temp file so background runs
// stay out of the user's session history. The daemon's own reader still opens
// the real DB directly.
func openCodeEnv() []string {
	f, err := os.CreateTemp("", "opencode-summarize-*.db")
	if err != nil {
		return nil
	}
	_ = f.Close()
	return []string{"OPENCODE_DB=" + f.Name()}
}

func buildCommand(agentKind, prompt, model string) (Command, error) {
	spec, ok := agentSpecs[agentKind]
	if !ok {
		return Command{}, fmt.Errorf("unsupported agent kind: %s", agentKind)
	}
	cmd := Command{Binary: spec.binary, Args: spec.args(prompt, model)}
	if spec.env != nil {
		cmd.ExtraEnv = spec.env()
	}
	return cmd, nil
}

// ResolveCommand builds a non-interactive agent command and resolves the
// binary to an absolute path using the user's full login-shell PATH. The
// returned ResolvedCommand.Env must be set on exec.Cmd.Env.
//
// The environment merges the login shell's environment with the daemon's own
// (daemon wins on conflicts) and then enriches PATH, so provider credentials
// exported in shell profiles (e.g. AWS_* for Amazon Bedrock) reach agents even
// when the daemon was launched from a GUI context with a minimal environment.
func ResolveCommand(agentKind, prompt, model string) (ResolvedCommand, error) {
	base := shellenv.MergeLoginShellEnv(os.Environ())
	resolvedEnv := shellenv.ResolveEnvWithUserPath(base, os.Getenv("SHELL"))
	return ResolveCommandWithEnv(agentKind, prompt, model, resolvedEnv)
}

// ResolveCommandWithEnv is ResolveCommand with a caller-provided environment,
// so tests can set a controlled PATH without spawning a login shell.
func ResolveCommandWithEnv(agentKind, prompt, model string, env []string) (ResolvedCommand, error) {
	cmd, err := buildCommand(agentKind, prompt, model)
	if err != nil {
		return ResolvedCommand{}, err
	}

	binaryPath := strings.TrimSpace(shellenv.ResolveExecutablePathFromEnv(cmd.Binary, env))
	if !filepath.IsAbs(binaryPath) {
		return ResolvedCommand{}, fmt.Errorf("%w: %s", ErrBinaryNotFound, cmd.Binary)
	}

	return ResolvedCommand{Command: cmd, ResolvedBinary: binaryPath, Env: env}, nil
}
