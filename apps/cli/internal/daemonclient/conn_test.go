package daemonclient

import (
	"context"
	"errors"
	"fmt"
	"testing"
)

func TestIsRPCCode(t *testing.T) {
	wrapped := fmt.Errorf("call: %w", &RPCError{Code: -32004, Message: "missing"})
	if !IsRPCCode(wrapped, -32004) {
		t.Fatal("IsRPCCode should match a wrapped RPC error with the same code")
	}
	if IsRPCCode(wrapped, -32602) {
		t.Fatal("IsRPCCode should not match another code")
	}
	if IsRPCCode(errors.New("plain"), -32004) {
		t.Fatal("IsRPCCode should not match a non-RPC error")
	}
}

func TestConnectNamesAddressOnFailure(t *testing.T) {
	dialErr := errors.New("refused")
	dial := func(context.Context, string) (Conn, error) { return nil, dialErr }
	_, err := Connect(context.Background(), dial, "ws://127.0.0.1:9/ws")
	if !errors.Is(err, dialErr) || err.Error() != "connect to daemon at ws://127.0.0.1:9/ws: refused" {
		t.Fatalf("err = %v", err)
	}
}
