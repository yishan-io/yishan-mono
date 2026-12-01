// Package clitoolinstall installs and removes supported CLI tools on this node.
// The daemon owns CLI tool installs so the same flow works on local machines
// and remote nodes; the desktop renderer calls these operations over RPC.
package install

import (
	"context"
	"errors"
)

// ErrUnsupportedUninstall is returned when a tool cannot be uninstalled.
var ErrUnsupportedUninstall = errors.New("uninstall is not supported for this tool")

// Installer installs or removes one supported CLI tool on this node.
type Installer interface {
	// ToolID returns the stable tool identifier used by the daemon RPC.
	ToolID() string
	// Install makes the tool available on this node. It may run for minutes.
	Install(ctx context.Context) error
	// Uninstall removes a previously installed tool. Return ErrUnsupportedUninstall when unavailable.
	Uninstall(ctx context.Context) error
	// SupportsUninstall reports whether Uninstall is meaningful for this tool.
	SupportsUninstall() bool
}
