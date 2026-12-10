// Package cmdtest holds the test helpers the command group tests share.
package cmdtest

import (
	"context"
	"encoding/json"
	"io"
	"os"
	"testing"

	"github.com/spf13/cobra"

	"yishan/apps/cli/internal/platform/config"
)

// RecordedCall is one RPC call a FakeDaemon received.
type RecordedCall struct {
	Method string
	Params any
}

// FakeDaemon is a daemon connection that records calls and answers them
// with Handle.
type FakeDaemon struct {
	Calls  []RecordedCall
	Handle func(method string, params any, out any) error
}

// Call records the call and answers it with Handle.
func (client *FakeDaemon) Call(method string, params any, out any) error {
	client.Calls = append(client.Calls, RecordedCall{Method: method, Params: params})
	if client.Handle == nil {
		return nil
	}
	return client.Handle(method, params, out)
}

// CallContext is Call.
func (client *FakeDaemon) CallContext(_ context.Context, method string, params any, out any) error {
	return client.Call(method, params, out)
}

// SetNotificationHandler ignores the handler.
func (client *FakeDaemon) SetNotificationHandler(func(string, json.RawMessage)) {}

// Close does nothing.
func (client *FakeDaemon) Close() error { return nil }

// Methods lists the called methods in order.
func (client *FakeDaemon) Methods() []string {
	methods := make([]string, 0, len(client.Calls))
	for _, call := range client.Calls {
		methods = append(methods, call.Method)
	}
	return methods
}

// NewCommand builds a bare command with run and the flags register adds.
func NewCommand(
	name string,
	run func(*cobra.Command, []string) error,
	register func(*cobra.Command),
) *cobra.Command {
	command := &cobra.Command{Use: name, RunE: run, Args: cobra.ArbitraryArgs}
	command.SetOut(io.Discard)
	command.SetErr(io.Discard)
	register(command)
	return command
}

// CaptureStdout collects everything written to os.Stdout by run.
func CaptureStdout(t *testing.T, run func()) string {
	t.Helper()
	original := os.Stdout
	reader, writer, err := os.Pipe()
	if err != nil {
		t.Fatalf("create pipe: %v", err)
	}
	os.Stdout = writer
	run()
	_ = writer.Close()
	os.Stdout = original
	output, err := io.ReadAll(reader)
	if err != nil {
		t.Fatalf("read captured output: %v", err)
	}
	return string(output)
}

// IsolateHome points the Yishan home at a temporary directory for the whole
// test binary, so no test can reach the user's real home (stopping the
// daemon, for one, reads the daemon state file there), and runs the tests.
func IsolateHome(m *testing.M) int {
	home, err := os.MkdirTemp("", "yishan-cmd-test-home-")
	if err != nil {
		_, _ = os.Stderr.WriteString("create test home: " + err.Error() + "\n")
		return 1
	}
	defer func() { _ = os.RemoveAll(home) }()
	if err := os.Setenv(config.HomeEnvKey, home); err != nil {
		_, _ = os.Stderr.WriteString("set " + config.HomeEnvKey + ": " + err.Error() + "\n")
		return 1
	}
	return m.Run()
}
