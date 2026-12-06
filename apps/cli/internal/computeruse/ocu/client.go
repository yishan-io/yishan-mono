package ocu

import (
	"context"
	"fmt"
	"os/exec"
	"runtime"
	"strings"
	"time"
)

// commandTimeout bounds `doctor` and `turn-ended`, which answer at once.
const commandTimeout = 15 * time.Second

// Permissions are OCU's own macOS grants as `doctor` reports them, such as
// "granted"; empty when doctor does not report one.
type Permissions struct {
	Accessibility   string
	ScreenRecording string
}

// Doctor runs `doctor` and reads its permission line. Output is the whole
// report.
func (i Installation) Doctor(ctx context.Context) (Permissions, string, error) {
	ctx, cancel := context.WithTimeout(ctx, commandTimeout)
	defer cancel()
	out, err := exec.CommandContext(ctx, i.Binary, "doctor").CombinedOutput()
	report := string(out)
	if err != nil {
		return Permissions{}, report, fmt.Errorf("open-computer-use doctor: %w", err)
	}
	return parsePermissions(report), report, nil
}

// parsePermissions reads "Permissions: accessibility=granted, screenRecording=granted".
func parsePermissions(report string) Permissions {
	var perms Permissions
	for line := range strings.SplitSeq(report, "\n") {
		rest, ok := strings.CutPrefix(strings.TrimSpace(line), "Permissions:")
		if !ok {
			continue
		}
		for field := range strings.SplitSeq(rest, ",") {
			key, value, _ := strings.Cut(strings.TrimSpace(field), "=")
			switch key {
			case "accessibility":
				perms.Accessibility = value
			case "screenRecording":
				perms.ScreenRecording = value
			}
		}
		return perms
	}
	return perms
}

// OpenPermissions opens OCU's permission onboarding. On macOS the app is
// launched through LaunchServices as a new instance with no arguments, so
// the grants it asks for are OCU's own. Other systems have nothing to grant.
func (i Installation) OpenPermissions(ctx context.Context) error {
	if runtime.GOOS != "darwin" || i.App == "" {
		return ErrNoPermissions
	}
	ctx, cancel := context.WithTimeout(ctx, commandTimeout)
	defer cancel()
	if out, err := exec.CommandContext(ctx, "/usr/bin/open", "-n", i.App).CombinedOutput(); err != nil {
		return fmt.Errorf("open %s: %w: %s", i.App, err, strings.TrimSpace(string(out)))
	}
	return nil
}

// TurnEnded runs `turn-ended`, which tells every running OCU MCP process that
// the host's turn ended, so OCU hides its software cursor. It is a broadcast:
// the pinned PiG does not let a session send `notifications/turn-ended` over
// its own connection.
func (i Installation) TurnEnded(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, commandTimeout)
	defer cancel()
	if out, err := exec.CommandContext(ctx, i.Binary, "turn-ended").CombinedOutput(); err != nil {
		return fmt.Errorf("open-computer-use turn-ended: %w: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}
