//go:build darwin

package pushnotify

import (
	"context"
	"os/exec"
	"regexp"
	"strconv"
	"time"
)

var hidIdleTime = regexp.MustCompile(`"HIDIdleTime"\s*=\s*(\d+)`)

// SystemIdle reads how long macOS has had no keyboard or mouse input
// (IOHIDSystem's HIDIdleTime, in nanoseconds).
func SystemIdle(ctx context.Context) (time.Duration, bool) {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "/usr/sbin/ioreg", "-c", "IOHIDSystem", "-d", "4").Output()
	if err != nil {
		return 0, false
	}
	return parseHIDIdleTime(string(out))
}

func parseHIDIdleTime(ioreg string) (time.Duration, bool) {
	match := hidIdleTime.FindStringSubmatch(ioreg)
	if match == nil {
		return 0, false
	}
	nanos, err := strconv.ParseInt(match[1], 10, 64)
	if err != nil {
		return 0, false
	}
	return time.Duration(nanos), true
}
