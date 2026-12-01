package process

import (
	"os"
	"testing"
	"time"
)

// waitSessionExit blocks until the session's stdout reader has exited (all
// events delivered, session unregistered) or fails the test after a deadline.
func waitSessionExit(t *testing.T, session *Session) {
	t.Helper()
	select {
	case <-session.done:
	case <-time.After(10 * time.Second):
		t.Fatal("session did not exit before the deadline")
	}
}

func waitForManagerFileContent(t *testing.T, path string) string {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		content, err := os.ReadFile(path)
		if err == nil && len(content) > 0 {
			return string(content)
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", path)
	return ""
}
