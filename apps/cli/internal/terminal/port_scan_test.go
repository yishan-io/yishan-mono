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

func TestPortScanTurnedOffTakesNoHintsAndSendsNoEvents(t *testing.T) {
	m := NewManager()
	var events int
	m.SetPortsChangedListener(func([]DetectedPort) { events++ })
	m.SetPortScanEnabled(false)

	m.requestPortScanHint()
	if len(m.portScanHintCh) != 0 {
		t.Error("turned off: a scan hint was queued")
	}
	m.publishPortsIfChanged([]DetectedPort{{SessionID: "s", Port: 3000}})
	if events != 0 {
		t.Errorf("turned off: %d ports-changed events, want none", events)
	}
}

func TestPortScanTurnedBackOnScansAtOnce(t *testing.T) {
	m := NewManager()
	m.SetPortScanEnabled(false)
	m.SetPortScanEnabled(true)
	if len(m.portScanHintCh) != 1 {
		t.Error("turned back on: no scan hint was queued")
	}
	var events int
	m.SetPortsChangedListener(func([]DetectedPort) { events++ })
	m.publishPortsIfChanged([]DetectedPort{{SessionID: "s", Port: 3000}})
	if events != 1 {
		t.Errorf("turned back on: %d ports-changed events, want 1", events)
	}
}
