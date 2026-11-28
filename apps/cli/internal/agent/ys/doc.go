// Package ys is the Yishan agent ("ys"): Yishan's own coding agent, built on
// the PiG Go SDK (github.com/MichaelKinsy/PiG) and embedded in the daemon. It
// is a separate agent kind next to pi, Claude Code and Codex, and shares no
// code paths with the pi subprocess integration.
//
// The packages below ys own the agent host, credentials, system prompt and
// native extensions. The PiG version is pinned in go.mod; upgrade it in a PR of
// its own after reading the release notes for Go API changes.
package ys
