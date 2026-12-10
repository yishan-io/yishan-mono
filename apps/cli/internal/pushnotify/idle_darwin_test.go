//go:build darwin

package pushnotify

import (
	"testing"
	"time"
)

func TestParseHIDIdleTime(t *testing.T) {
	idle, ok := parseHIDIdleTime(`    | |   "HIDIdleTime" = 181000000000` + "\n")
	if !ok || idle != 181*time.Second {
		t.Fatalf("got %v %v", idle, ok)
	}
	if _, ok := parseHIDIdleTime("no idle time here"); ok {
		t.Fatal("parsed an idle time from nothing")
	}
}
