// Package nativeagent is the Yishan agent ("ys"): Yishan's own coding agent,
// built on the PiG Go SDK (github.com/MichaelKinsy/PiG) and embedded in the
// daemon. Unlike the agents under internal/agent (pi, Claude Code, Codex),
// which run as external CLI processes, it runs in-process, and it shares no
// code paths with the pi subprocess integration.
//
// The packages below nativeagent own the agent host, credentials, system
// prompt and native extensions; only they may import PiG. The PiG version is
// pinned in go.mod; upgrade it in a PR of its own after reading the release
// notes for Go API changes.
package nativeagent
