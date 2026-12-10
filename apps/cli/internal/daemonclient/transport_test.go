package daemonclient

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	relayprotocol "yishan/packages/relay-protocol-go"
)

func TestDaemonClientSharedTransport(t *testing.T) {
	url := serveTestDaemonRPC(t)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	var result string
	if err := New(url).Call(ctx, "test.result", nil, &result); err != nil || result != "done" {
		t.Fatalf("single call = %q, %v", result, err)
	}

	client, err := NewPersistent(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	notifications := make(chan string, 1)
	client.SetNotificationHandler(func(method string, _ json.RawMessage) { notifications <- method })
	if err := client.CallContext(ctx, "test.result", nil, &result); err != nil || result != "done" {
		t.Fatalf("persistent call = %q, %v", result, err)
	}
	select {
	case got := <-notifications:
		if got != "test.progress" {
			t.Fatalf("notification = %q", got)
		}
	default:
		t.Fatal("notification not delivered before response")
	}
	var rpcErr *RPCError
	if err := client.CallContext(ctx, "test.error", nil, nil); !errors.As(err, &rpcErr) || rpcErr.Code != -32000 {
		t.Fatalf("RPC error = %v", err)
	}
}

func TestDaemonClientSingleCallHonorsDeadline(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 250*time.Millisecond)
	defer cancel()
	err := New(serveTestDaemonRPC(t)).Call(ctx, "test.wait", nil, nil)
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("single call = %v, want deadline exceeded", err)
	}
}

func serveTestDaemonRPC(t *testing.T) string {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upgrader := websocket.Upgrader{}
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		for {
			var req relayprotocol.Request
			if err := conn.ReadJSON(&req); err != nil {
				return
			}
			response := relayprotocol.Response{JSONRPC: "2.0", ID: req.ID}
			switch req.Method {
			case "test.result":
				notification := relayprotocol.Notification{JSONRPC: "2.0", Method: "test.progress"}
				if err := conn.WriteJSON(notification); err != nil {
					return
				}
				response.Result = "done"
			case "test.error":
				response.Error = &relayprotocol.RPCError{Code: -32000, Message: "test failure"}
			case "test.wait":
				continue
			}
			if err := conn.WriteJSON(response); err != nil {
				return
			}
		}
	}))
	t.Cleanup(server.Close)
	return "ws://" + strings.TrimPrefix(server.URL, "http://")
}
