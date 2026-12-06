// Package computeruse serves computerUse.*: installing open-computer-use
// (package ocu), the MCP server that gives the Yishan agent computer use, and
// reporting its macOS permissions.
package computeruse

// The computerUse methods.
const (
	MethodStatus          = "computerUse.status"
	MethodInstall         = "computerUse.install"
	MethodUninstall       = "computerUse.uninstall"
	MethodOpenPermissions = "computerUse.openPermissions"
)

// Status is computer use on this machine.
type Status struct {
	// Supported is false on a system the pinned release has no build for.
	Supported bool `json:"supported"`
	// Version is the release this Yishan build installs.
	Version   string `json:"version"`
	Installed bool   `json:"installed"`
	// BinaryPath is the installed native binary.
	BinaryPath string `json:"binaryPath,omitempty"`
	// Permissions are open-computer-use's own grants; macOS only, when
	// installed and its doctor answered.
	Permissions *Permissions `json:"permissions,omitempty"`
	// PermissionsError is why the grants could not be read.
	PermissionsError string `json:"permissionsError,omitempty"`
}

// Permissions are the grants open-computer-use reports, such as "granted".
type Permissions struct {
	Accessibility   string `json:"accessibility"`
	ScreenRecording string `json:"screenRecording"`
}
