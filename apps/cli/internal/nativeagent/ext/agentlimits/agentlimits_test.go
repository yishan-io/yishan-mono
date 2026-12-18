package agentlimits

import (
	"testing"

	"yishan/apps/cli/internal/nativeagent/scope"
)

// Without limits, a read-only session is refused what could change files.
func TestGuard_ReadOnlyWithoutLimits(t *testing.T) {
	sc := scope.Scope{CWD: "/w"}
	readOnly := New(nil, sc, true)
	if err := readOnly.CheckWrite(t.Context(), "write", "/w/file"); err == nil {
		t.Error("a read-only session may write")
	}
	if err := readOnly.prepareShell(t.Context()); err == nil {
		t.Error("a read-only session may run a command")
	}
	if err := New(nil, sc, false).CheckWrite(t.Context(), "write", "/w/file"); err != nil {
		t.Errorf("a session without limits is refused: %v", err)
	}
}
