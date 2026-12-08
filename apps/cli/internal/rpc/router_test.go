package rpc

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"testing"

	"yishan/apps/cli/internal/apperror"
)

func fakeCallHandler(tag string) Handler {
	return HandlerFunc(
		func(ctx context.Context, connection *Connection, method string, params json.RawMessage) (any, error) {
			return tag, nil
		},
	)
}

func TestRouter_Routing(t *testing.T) {
	cases := []struct {
		name       string
		namespaces []string
		method     string
		want       string
	}{
		{"dotted method routes to its namespace", []string{"git", "system"}, "git.status", "git"},
		{"bare method routes to the exact registration", []string{"list", "system"}, "list", "list"},
		{"unknown namespace falls back to system", []string{"workspace", "system"}, "daemon.ping", "system"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			router := NewRouter()
			for _, namespace := range tc.namespaces {
				router.Register(namespace, fakeCallHandler(namespace))
			}
			got, err := router.Call(context.Background(), &Connection{}, tc.method, nil)
			if err != nil {
				t.Fatalf("Call: %v", err)
			}
			if got != tc.want {
				t.Fatalf("routed to %v, want %s handler", got, tc.want)
			}
		})
	}
}

func TestRouter_NoSystemHandlerReturnsMethodNotFound(t *testing.T) {
	router := NewRouter()

	_, err := router.Call(context.Background(), &Connection{}, "unknown.method", nil)
	var rpcErr *Error
	if !errors.As(err, &rpcErr) || rpcErr.Code != CodeMethodNotFound {
		t.Fatalf("expected method-not-found RPC error, got %v", err)
	}
}

func TestHandleMessage_RejectsBadRequests(t *testing.T) {
	cases := []struct {
		name    string
		message string
		code    int
		id      any
	}{
		{"parse error", `{not json`, CodeParseError, nil},
		{"invalid request version echoes the id", `{"jsonrpc":"1.0","id":1,"method":"list"}`,
			CodeInvalidRequest, float64(1)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := NewServer(fakeCallHandler("ok"))
			resp := server.HandleMessage(context.Background(), &Connection{}, []byte(tc.message))
			if resp == nil || resp.Error == nil || resp.Error.Code != tc.code {
				t.Fatalf("expected error code %d, got %#v", tc.code, resp)
			}
			if tc.id != nil && resp.ID != tc.id {
				t.Fatalf("expected id %v echoed, got %#v", tc.id, resp.ID)
			}
		})
	}
}

func TestHandleMessage_NotificationReturnsNil(t *testing.T) {
	server := NewServer(fakeCallHandler("ok"))

	resp := server.HandleMessage(
		context.Background(),
		&Connection{},
		[]byte(`{"jsonrpc":"2.0","method":"workspace.create"}`),
	)
	if resp != nil {
		t.Fatalf("expected nil response for notification, got %#v", resp)
	}
}

func TestHandleMessage_Success(t *testing.T) {
	server := NewServer(fakeCallHandler("ok"))

	resp := server.HandleMessage(
		context.Background(),
		&Connection{},
		[]byte(`{"jsonrpc":"2.0","id":7,"method":"list"}`),
	)
	if resp == nil || resp.Error != nil {
		t.Fatalf("unexpected error response: %#v", resp)
	}
	if resp.ID != float64(7) || string(resp.Result.(json.RawMessage)) != `"ok"` {
		t.Fatalf("unexpected response: %#v", resp)
	}
}

func TestHandleMessage_StructuredErrorPassthrough(t *testing.T) {
	server := NewServer(
		HandlerFunc(
			func(ctx context.Context, connection *Connection, method string, params json.RawMessage) (any, error) {
				return nil, NewError(CodeNotFound, "workspace not found")
			},
		),
	)

	resp := server.HandleMessage(
		context.Background(),
		&Connection{},
		[]byte(`{"jsonrpc":"2.0","id":1,"method":"workspace.health"}`),
	)
	if resp == nil || resp.Error == nil || resp.Error.Code != CodeNotFound ||
		resp.Error.Message != "workspace not found" {
		t.Fatalf("unexpected response: %#v", resp)
	}
}

func TestMapError_ApplicationCodesMapToWireCodes(t *testing.T) {
	cases := []struct {
		name string
		code apperror.Code
		want int
	}{
		{"invalid params", apperror.InvalidParams, CodeInvalidParams},
		{"not found", apperror.NotFound, CodeNotFound},
		{"path restricted", apperror.PathRestricted, CodePathRestricted},
		{"tool unavailable", apperror.ToolUnavailable, CodeToolUnavailable},
		{"session inactive", apperror.SessionInactive, CodeSessionInactive},
		{"unknown code falls back to server error", "unmapped", CodeServerError},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := MapError(apperror.New(tc.code, "boom"))
			if got == nil || got.Code != tc.want {
				t.Fatalf("MapRPCError(%q) = %#v, want code %d", tc.code, got, tc.want)
			}
		})
	}
}

func TestMapError_ApplicationErrorKeepsOriginalMessage(t *testing.T) {
	err := fmt.Errorf("wrapped: %w", apperror.New(apperror.NotFound, "workspace not found"))
	got := MapError(err)
	if got == nil || got.Code != CodeNotFound || got.Message != "workspace not found" {
		t.Fatalf("MapRPCError(wrapped) = %#v, want code %d", got, CodeNotFound)
	}
}

func TestHandleBinaryFrame_IgnoresMalformedFrames(t *testing.T) {
	calls := 0
	server := NewServer(fakeCallHandler("ok"))
	server.BinaryFrameHandler = BinaryFrameHandlerFunc(
		func(connection *Connection, opcode byte, sessionID string, payload []byte) {
			calls++
		},
	)

	server.HandleBinaryFrame(&Connection{}, []byte{0x01, 0x61})
	if calls != 0 {
		t.Fatalf("expected short frame ignored, got %d calls", calls)
	}
	server.HandleBinaryFrame(&Connection{}, []byte{0x01, 0x61, 0x00, 0x78, 0x79})
	if calls != 1 {
		t.Fatalf("expected valid frame dispatched, got %d calls", calls)
	}
}

// BinaryFrameHandlerFunc adapts a plain function to BinaryFrameHandler.
type BinaryFrameHandlerFunc func(connection *Connection, opcode byte, sessionID string, payload []byte)

// HandleBinaryFrame implements BinaryFrameHandler.
func (f BinaryFrameHandlerFunc) HandleBinaryFrame(
	connection *Connection,
	opcode byte,
	sessionID string,
	payload []byte,
) {
	f(connection, opcode, sessionID, payload)
}

func TestRouterCall_RemoteConnectionReachesOnlyRemoteMethods(t *testing.T) {
	router := NewRouter()
	RegisterNoParams(router, "demo.remote", func(context.Context) (string, error) { return "ok", nil }, AllowRemote)
	RegisterNoParams(router, "demo.local", func(context.Context) (string, error) { return "ok", nil })
	router.Register("legacy", HandlerFunc(func(context.Context, *Connection, string, json.RawMessage) (any, error) {
		return "ok", nil
	}))
	remote := NewRemoteConnection(nil)
	for _, tc := range []struct {
		name       string
		connection *Connection
		method     string
		wantCode   int
	}{
		{"remote method over relay", remote, "demo.remote", 0},
		{"local method over relay", remote, "demo.local", CodeForbidden},
		{"namespace handler over relay", remote, "legacy.call", CodeForbidden},
		{"unknown method over relay", remote, "demo.missing", CodeForbidden},
		{"local method locally", &Connection{}, "demo.local", 0},
		{"namespace handler locally", &Connection{}, "legacy.call", 0},
		{"local method without connection", nil, "demo.local", 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := router.Call(context.Background(), tc.connection, tc.method, nil)
			if tc.wantCode == 0 {
				if err != nil {
					t.Fatalf("Call error = %v", err)
				}
				return
			}
			if got := MapError(err); got == nil || got.Code != tc.wantCode {
				t.Fatalf("Call error = %#v, want code %d", got, tc.wantCode)
			}
		})
	}
}
