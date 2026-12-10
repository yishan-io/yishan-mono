package detect

import (
	"context"
	"os/exec"
	"runtime"
	"time"

	"yishan/apps/cli/internal/platform/shellenv"
)

const gitProbeTimeout = 5 * time.Second

// macOSGitStubPath is the git on a fresh macOS. Without the Command Line Tools it is only a stub: running it
// opens the system installer dialog instead of running git.
const macOSGitStubPath = "/usr/bin/git"

// GitStatus represents the status of the local git binary.
type GitStatus struct {
	// Installed is true when a working git binary is found in the user's PATH.
	Installed bool `json:"installed"`
	// Version is the installed git version, if detected.
	Version string `json:"version,omitempty"`
	// StatusDetail is a human-readable summary of the detection result.
	StatusDetail string `json:"statusDetail"`
}

// gitProbe holds the steps of git detection, replaceable in tests.
type gitProbe struct {
	findGit               func() (string, bool)
	needsDeveloperTools   func(gitPath string) bool
	developerToolsPresent func(ctx context.Context) bool
	readVersion           func(ctx context.Context, gitPath string) string
}

var defaultGitProbe = gitProbe{
	findGit: func() (string, bool) {
		return shellenv.FindExecutable("git", resolveDetectionEnv())
	},
	needsDeveloperTools: func(gitPath string) bool {
		return runtime.GOOS == "darwin" && gitPath == macOSGitStubPath
	},
	developerToolsPresent: func(ctx context.Context) bool {
		return exec.CommandContext(ctx, "xcode-select", "-p").Run() == nil
	},
	readVersion: readGitVersion,
}

// Git detects whether a working git is installed. It is cheap enough to run on every call, so it is not cached.
func Git(ctx context.Context) GitStatus {
	ctx, cancel := context.WithTimeout(ctx, gitProbeTimeout)
	defer cancel()
	return defaultGitProbe.detect(ctx)
}

func (p gitProbe) detect(ctx context.Context) GitStatus {
	gitPath, ok := p.findGit()
	if !ok {
		return GitStatus{StatusDetail: "Git is not installed"}
	}
	if p.needsDeveloperTools(gitPath) && !p.developerToolsPresent(ctx) {
		return GitStatus{StatusDetail: "Git needs the Xcode Command Line Tools, which are not installed"}
	}

	version := p.readVersion(ctx, gitPath)
	detail := "Detected"
	if version != "" {
		detail = "Detected version " + version
	}
	return GitStatus{Installed: true, Version: version, StatusDetail: detail}
}

// readGitVersion runs `git --version` and extracts the first semver string.
func readGitVersion(ctx context.Context, gitPath string) string {
	output, err := exec.CommandContext(ctx, gitPath, "--version").CombinedOutput()
	if err != nil {
		return ""
	}
	return versionPattern.FindString(string(output))
}
