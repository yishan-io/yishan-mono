package relayprotocol

import (
	"errors"
	"reflect"
	"testing"
)

// eventFixtures mirrors the event sections of testdata/v2-fixtures.json.
type eventFixtures struct {
	EventFrames []struct {
		Name  string     `json:"name"`
		Frame EventFrame `json:"frame"`
		Wire  string     `json:"wire"`
	} `json:"eventFrames"`
	EventAcks []struct {
		Name string   `json:"name"`
		Ack  EventAck `json:"ack"`
		Wire string   `json:"wire"`
	} `json:"eventAcks"`
	InvalidEventFrames []struct {
		Name string `json:"name"`
		Wire string `json:"wire"`
	} `json:"invalidEventFrames"`
	InvalidEventAcks []struct {
		Name string `json:"name"`
		Wire string `json:"wire"`
	} `json:"invalidEventAcks"`
}

func loadEventFixtures(t *testing.T) eventFixtures {
	t.Helper()
	var fixtures eventFixtures
	loadFixtureFile(t, &fixtures)
	return fixtures
}

func TestEventFrameFixtures(t *testing.T) {
	for _, fx := range loadEventFixtures(t).EventFrames {
		t.Run(fx.Name, func(t *testing.T) {
			wire, err := EncodeEventFrame(fx.Frame)
			if err != nil {
				t.Fatalf("encode: %v", err)
			}
			if string(wire) != fx.Wire {
				t.Errorf("encode:\n got %s\nwant %s", wire, fx.Wire)
			}
			if kind, err := FrameKind([]byte(fx.Wire)); err != nil || kind != KindEvent {
				t.Errorf("FrameKind = %q, %v; want event", kind, err)
			}
			decoded, err := DecodeEventFrame([]byte(fx.Wire))
			if err != nil {
				t.Fatalf("decode: %v", err)
			}
			want := fx.Frame
			want.V, want.Kind = ProtocolVersion, KindEvent
			if !reflect.DeepEqual(decoded, want) {
				t.Errorf("decode = %+v, want %+v", decoded, want)
			}
		})
	}
}

func TestEventAckFixtures(t *testing.T) {
	for _, fx := range loadEventFixtures(t).EventAcks {
		t.Run(fx.Name, func(t *testing.T) {
			wire, err := EncodeEventAck(fx.Ack)
			if err != nil {
				t.Fatalf("encode: %v", err)
			}
			if string(wire) != fx.Wire {
				t.Errorf("encode:\n got %s\nwant %s", wire, fx.Wire)
			}
			decoded, err := DecodeEventAck([]byte(fx.Wire))
			if err != nil {
				t.Fatalf("decode: %v", err)
			}
			want := fx.Ack
			want.V, want.Kind = ProtocolVersion, KindEventAck
			if decoded != want {
				t.Errorf("decode = %+v, want %+v", decoded, want)
			}
		})
	}
}

func TestInvalidEventFixtures(t *testing.T) {
	fixtures := loadEventFixtures(t)
	for _, fx := range fixtures.InvalidEventFrames {
		t.Run("frame/"+fx.Name, func(t *testing.T) {
			if _, err := DecodeEventFrame([]byte(fx.Wire)); !errors.Is(err, ErrInvalidEnvelope) {
				t.Errorf("decode error = %v, want ErrInvalidEnvelope", err)
			}
		})
	}
	for _, fx := range fixtures.InvalidEventAcks {
		t.Run("ack/"+fx.Name, func(t *testing.T) {
			if _, err := DecodeEventAck([]byte(fx.Wire)); !errors.Is(err, ErrInvalidEnvelope) {
				t.Errorf("decode error = %v, want ErrInvalidEnvelope", err)
			}
		})
	}
}

func TestEventKindsAreNotClientEnvelopes(t *testing.T) {
	wire := `{"v":2,"kind":"eventAck","id":"ev_1","status":"accepted"}`
	if _, err := DecodeEnvelope([]byte(wire)); !errors.Is(err, ErrInvalidEnvelope) {
		t.Errorf("DecodeEnvelope error = %v, want ErrInvalidEnvelope", err)
	}
	if kind, err := FrameKind([]byte(wire)); err != nil || kind != KindEventAck {
		t.Errorf("FrameKind = %q, %v; want eventAck", kind, err)
	}
}
