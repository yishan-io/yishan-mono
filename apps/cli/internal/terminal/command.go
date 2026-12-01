package terminal

import (
	"runtime"
	"strings"

	"yishan/apps/cli/internal/platform/shellenv"
)

func resolveCommand(req StartRequest, goos, shellEnv, bashRCFile string) (string, []string) {
	command := strings.TrimSpace(req.Command)
	if command != "" {
		return command, req.Args
	}

	defaultCommand := resolveDefaultCommand(goos, shellEnv)
	if len(req.Args) > 0 {
		return defaultCommand, req.Args
	}

	return defaultCommand, resolveDefaultArgs(defaultCommand, goos, bashRCFile)
}

func resolveDefaultCommand(goos string, shellEnv string) string {
	if goos != "windows" {
		resolvedShell := strings.TrimSpace(shellEnv)
		if resolvedShell != "" {
			return resolvedShell
		}
	}

	if goos == "windows" {
		return "cmd.exe"
	}

	if goos == "darwin" {
		return "/bin/zsh"
	}

	return "/bin/bash"
}

func resolveDefaultArgs(command, goos, bashRCFile string) []string {
	if goos == "windows" {
		return nil
	}

	shellName := strings.ToLower(strings.TrimSpace(command))
	if lastSlash := strings.LastIndexAny(shellName, "/\\"); lastSlash >= 0 {
		shellName = shellName[lastSlash+1:]
	}

	switch shellName {
	case "bash":
		if bashRCFile != "" {
			return []string{"--rcfile", bashRCFile, "-i"}
		}
		return []string{"--login"}
	case "zsh", "fish":
		return []string{"-l"}
	default:
		return nil
	}
}

func resolveEnv(baseEnv []string, requestEnv []string) []string {
	env := append([]string{}, baseEnv...)
	env = shellenv.Upsert(env, "TERM", shellenv.ValueOrDefault(env, "TERM", "xterm-256color"))
	env = shellenv.Upsert(env, "COLORTERM", shellenv.ValueOrDefault(env, "COLORTERM", "truecolor"))
	env = shellenv.Upsert(env, "LANG", shellenv.ValueOrDefault(env, "LANG", "en_US.UTF-8"))
	env = mergeEnvOverrides(env, requestEnv)
	env = shellenv.ResolveManagedRuntimeEnv(
		env,
		resolveDefaultCommand(runtime.GOOS, shellenv.ValueOrDefault(env, "SHELL", "")),
	)
	return env
}

func mergeEnvOverrides(env []string, overrides []string) []string {
	for _, entry := range overrides {
		key, value, ok := strings.Cut(entry, "=")
		if !ok || strings.TrimSpace(key) == "" {
			env = append(env, entry)
			continue
		}
		env = shellenv.Upsert(env, key, value)
	}
	return env
}
