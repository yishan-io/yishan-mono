package daemonclient

import (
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
