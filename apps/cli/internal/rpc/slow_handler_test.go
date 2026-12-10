package rpc

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/rs/zerolog"
	"github.com/rs/zerolog/log"
)

func TestServer_WarnsAboutSlowHandler(t *testing.T) {
	for _, tc := range []struct {
		name       string
		connection *Connection
		wantRemote bool
	}{
		{"local", &Connection{}, false},
		{"remote", &Connection{remote: true}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			output := captureLog(t)
			server := NewServer(HandlerFunc(func(context.Context, *Connection, string, json.RawMessage) (any, error) {
				time.Sleep(60 * time.Millisecond)
				return "ok", nil
			}))
			server.SlowHandlerThreshold = 20 * time.Millisecond

			request := []byte(`{"jsonrpc":"2.0","id":1,"method":"demo.slow"}`)
			server.HandleMessage(context.Background(), tc.connection, request)

			lines := logLines(t, output)
			if len(lines) != 2 || lines[0]["message"] != "rpc handler still running" ||
				lines[1]["message"] != "rpc handler slow" {
				t.Fatalf("logs = %v, want a still-running then a slow warning", lines)
			}
			slow := lines[1]
			if slow["method"] != "demo.slow" || slow["remote"] != tc.wantRemote || slow["duration"].(float64) < 60 {
				t.Fatalf("slow warning = %v, want method, remote=%v and duration >= 60ms", slow, tc.wantRemote)
			}
		})
	}
}

func TestServer_DoesNotWarnAboutFastHandler(t *testing.T) {
	output := captureLog(t)
	server := NewServer(HandlerFunc(func(context.Context, *Connection, string, json.RawMessage) (any, error) {
		return "ok", nil
	}))

	server.HandleMessage(context.Background(), &Connection{}, []byte(`{"jsonrpc":"2.0","id":1,"method":"demo.fast"}`))

	if output.Len() != 0 {
		t.Fatalf("unexpected logs: %s", output.String())
	}
}

func captureLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var output bytes.Buffer
	previous := log.Logger
	log.Logger = zerolog.New(&output)
	t.Cleanup(func() { log.Logger = previous })
	return &output
}

func logLines(t *testing.T, output *bytes.Buffer) []map[string]any {
	t.Helper()
	var lines []map[string]any
	for _, line := range strings.Split(strings.TrimSpace(output.String()), "\n") {
		var entry map[string]any
		if err := json.Unmarshal([]byte(line), &entry); err != nil {
			t.Fatalf("log line %q: %v", line, err)
		}
		lines = append(lines, entry)
	}
	return lines
}
