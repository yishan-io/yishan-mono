package rpc

import (
	"bytes"
	"testing"
)

// TestBinaryFrameEncodeDecode verifies the binary PTY frame format round-trips
// and rejects malformed frames.
func TestBinaryFrameEncodeDecode(t *testing.T) {
	cases := []struct {
		name      string
		opcode    byte
		sessionID string
		payload   []byte
	}{
		{name: "input", opcode: BinaryFrameOpcodeInput, sessionID: "s1", payload: []byte("keystroke")},
		{name: "output", opcode: BinaryFrameOpcodeOutput, sessionID: "s-remote-2", payload: []byte("hello\x00world")},
		{name: "empty payload", opcode: BinaryFrameOpcodeOutput, sessionID: "s3", payload: nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			frame := EncodeBinaryFrame(tc.opcode, tc.sessionID, tc.payload)
			opcode, sessionID, payload, ok := DecodeBinaryFrame(frame)
			if !ok {
				t.Fatal("expected valid frame")
			}
			if opcode != tc.opcode || string(sessionID) != tc.sessionID || !bytes.Equal(payload, tc.payload) {
				t.Errorf("round trip mismatch: opcode=%d session=%q payload=%q", opcode, sessionID, payload)
			}
		})
	}

	for _, bad := range [][]byte{nil, {0x01}, {0x01, 'a'}, {0x01, 0}} {
		if _, _, _, ok := DecodeBinaryFrame(bad); ok {
			t.Errorf("expected malformed frame to be rejected: %v", bad)
		}
	}
}
