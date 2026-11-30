package terminal

import (
	"encoding/json"
	"testing"
)

func TestListDetectedPortsEncodesNoPortsAsEmptyArray(t *testing.T) {
	m := NewManager()
	encoded, err := json.Marshal(m.ListDetectedPorts())
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if string(encoded) != "[]" {
		t.Fatalf("got %s, want []", encoded)
	}
}
