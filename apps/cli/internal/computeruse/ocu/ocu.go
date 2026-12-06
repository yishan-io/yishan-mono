// Package ocu installs and runs open-computer-use (OCU), the MCP server that
// gives the Yishan agent computer use: github.com/iFurySt/open-computer-use.
//
// Yishan pins one OCU release (release.go), downloads it on demand from
// GitHub, checks its sha256 and keeps it under <tools>/open-computer-use/<version>/.
// On macOS the release is OCU's signed app: the native binary serves `mcp`
// and hands the work to an app agent it starts through LaunchServices, so
// Accessibility and Screen Recording are granted to OCU itself, not to the
// process that spawns it.
package ocu

import "path/filepath"

// ServerName is the MCP server name OCU is known by; its tools are
// mcp__open_computer_use__<tool>.
const ServerName = "open-computer-use"

// Installation is an installed OCU release.
type Installation struct {
	Version string
	// Dir is the version's directory.
	Dir string
	// Binary is the native executable: `mcp`, `doctor`, `turn-ended`.
	Binary string
	// App is the macOS app bundle; empty on other systems.
	App string
}

// layout is where an extracted release keeps its files, relative to the
// version's directory.
type layout struct {
	binary string
	app    string
}

const macApp = "Open Computer Use.app"

func layoutFor(goos string) layout {
	switch goos {
	case "darwin":
		return layout{binary: filepath.Join(macApp, "Contents", "MacOS", "OpenComputerUse"), app: macApp}
	case "windows":
		return layout{binary: "open-computer-use.exe"}
	default:
		return layout{binary: "open-computer-use"}
	}
}

func installationIn(goos, dir, version string) Installation {
	files := layoutFor(goos)
	install := Installation{Version: version, Dir: dir, Binary: filepath.Join(dir, files.binary)}
	if files.app != "" {
		install.App = filepath.Join(dir, files.app)
	}
	return install
}
