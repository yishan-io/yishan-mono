// Package nativeagent is the Yishan agent ("ys"): Yishan's own coding agent,
// built on the PiG Go SDK (github.com/MichaelKinsy/PiG) and embedded in the
// daemon. Unlike the agents under internal/agent (pi, Claude Code, Codex),
// which run as external CLI processes, it runs in-process, and it shares no
// code paths with the pi subprocess integration.
//
// Agent (New) is the entry point: one per process, it shares a model runtime
// across sessions and keeps at most one open session per id. Below it:
//
//   - session: one open session (run, state, transcript, events, stop)
//   - conversation: transcript messages, session events, SDK mappings
//   - provider: model runtime, models, API keys and subscription sign-in
//   - resource: skills a session loads (later prompt templates, MCP)
//   - history: stored transcripts on disk
//   - credential, prompt, ui, ext: credential storage, the system prompt, the
//     user-interaction port and native extensions
//
// Only these packages may import PiG. The PiG version is pinned in go.mod;
// upgrade it in a PR of its own after reading the release notes for Go API
// changes.
package nativeagent
