//go:build !windows

package shellenv

import (
	"os/exec"
	"testing"
	"time"
)

func TestLoginShellCommandsTimeOutWhenTheShellHangs(t *testing.T) {
	previous := execTimeout
	execTimeout = 200 * time.Millisecond
	t.Cleanup(func() { execTimeout = previous })
	// A shell that reads its input but never answers.
	shell, err := startShell(exec.Command("/bin/sh", "-c", "cat >/dev/null"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = shell.Close() })
	start := time.Now()
	if output, err := shell.Exec("echo hi"); err != nil || output != "" {
		t.Fatalf("Exec = %q, %v", output, err)
	}
	if waited := time.Since(start); waited > 2*time.Second {
		t.Fatalf("Exec waited %v", waited)
	}
}

func TestLoginShellCommandsReturnWhenTheShellExits(t *testing.T) {
	shell, err := startShell(exec.Command("/bin/sh", "-c", "exit 0"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = shell.Close() })
	done := make(chan string, 1)
	go func() {
		output, _ := shell.Exec("echo hi")
		done <- output
	}()
	select {
	case output := <-done:
		if output != "" {
			t.Fatalf("Exec = %q", output)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("Exec waited on a shell that had exited")
	}
}

func TestLoginShellRunsCommands(t *testing.T) {
	shell, err := startShell(exec.Command("/bin/sh"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = shell.Close() })
	if output, err := shell.Exec("echo hi"); err != nil || output != "hi" {
		t.Fatalf("Exec = %q, %v", output, err)
	}
}
