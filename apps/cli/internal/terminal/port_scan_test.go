package terminal

import (
	"context"
	"encoding/json"
	"testing"
)

func TestListDetectedPortsEncodesNoPortsAsEmptyArray(t *testing.T) {
	m := NewManager()
	encoded, err := json.Marshal(m.ListDetectedPorts(context.Background()))
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if string(encoded) != "[]" {
		t.Fatalf("got %s, want []", encoded)
	}
}

func TestPortsChangedEventEncodesNoPortsAsEmptyArray(t *testing.T) {
	m := NewManager()
	var got []DetectedPort
	m.SetPortsChangedListener(func(ports []DetectedPort) { got = ports })
	m.publishPortsChanged(nil)
	encoded, err := json.Marshal(got)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if string(encoded) != "[]" {
		t.Fatalf("got %s, want []", encoded)
	}
}
