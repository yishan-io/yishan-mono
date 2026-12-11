package protocol

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	"yishan/apps/cli/internal/rpc/jsonrpc"
)

// fixturesPath is packages/relay-protocol/v2-fixtures.json at the repo root,
// which the TypeScript relay tests read as well.
const fixturesPath = "../../../../../../packages/relay-protocol/v2-fixtures.json"

// v2Fixtures mirrors the fixtures file at fixturesPath.
type v2Fixtures struct {
	Constants struct {
		Version              int    `json:"protocolVersion"`
		QueryParam           string `json:"protocolQueryParam"`
		MaxFrameBytes        int    `json:"maxFrameBytes"`
		MaxClientFrameBytes  int    `json:"maxClientFrameBytes"`
		MaxClientIDLength    int    `json:"maxClientIdLength"`
		CloseReplaced        int    `json:"closeReplaced"`
		CloseUpgradeRequired int    `json:"closeUpgradeRequired"`
		PingFrame            string `json:"pingFrame"`
		PongFrame            string `json:"pongFrame"`
		MethodNodeStatus     string `json:"methodNodeStatus"`
		MethodAuth           string `json:"methodAuth"`
		CodeNodeOffline      int    `json:"codeNodeOffline"`
		CodeFrameTooLarge    int    `json:"codeFrameTooLarge"`
	} `json:"constants"`
	Envelopes []struct {
		Name     string   `json:"name"`
		Envelope Envelope `json:"envelope"`
		Wire     string   `json:"wire"`
	} `json:"envelopes"`
	InvalidEnvelopes []struct {
		Name string `json:"name"`
		Wire string `json:"wire"`
	} `json:"invalidEnvelopes"`
	Binary []struct {
		Name     string `json:"name"`
		ClientID string `json:"clientId"`
		FrameHex string `json:"frameHex"`
		WireHex  string `json:"wireHex"`
	} `json:"binary"`
	InvalidBinary []struct {
		Name    string `json:"name"`
		WireHex string `json:"wireHex"`
	} `json:"invalidBinary"`
	NodeStatus []struct {
		Status   NodeStatus `json:"status"`
		ClientID string     `json:"clientId"`
		Wire     string     `json:"wire"`
	} `json:"nodeStatus"`
}

func loadV2Fixtures(t *testing.T) v2Fixtures {
	t.Helper()
	var fixtures v2Fixtures
	loadFixtureFile(t, &fixtures)
	return fixtures
}

// loadFixtureFile parses the fixtures file at fixturesPath into target.
func loadFixtureFile(t *testing.T, target any) {
	t.Helper()
	data, err := os.ReadFile(fixturesPath)
	if err != nil {
		t.Fatalf("read fixtures: %v", err)
	}
	if err := json.Unmarshal(data, target); err != nil {
		t.Fatalf("parse fixtures: %v", err)
	}
}

func TestV2ConstantsMatchFixtures(t *testing.T) {
	c := loadV2Fixtures(t).Constants
	checks := []struct {
		name      string
		got, want any
	}{
		{"protocolVersion", Version, c.Version},
		{"protocolQueryParam", QueryParam, c.QueryParam},
		{"maxFrameBytes", MaxFrameBytes, c.MaxFrameBytes},
		{"maxClientFrameBytes", MaxClientFrameBytes, c.MaxClientFrameBytes},
		{"maxClientIdLength", MaxClientIDLength, c.MaxClientIDLength},
		{"closeReplaced", CloseReplaced, c.CloseReplaced},
		{"closeUpgradeRequired", CloseUpgradeRequired, c.CloseUpgradeRequired},
		{"pingFrame", PingFrame, c.PingFrame},
		{"pongFrame", PongFrame, c.PongFrame},
		{"methodNodeStatus", MethodNodeStatus, c.MethodNodeStatus},
		{"methodAuth", MethodAuth, c.MethodAuth},
		{"codeNodeOffline", CodeNodeOffline, c.CodeNodeOffline},
		{"codeFrameTooLarge", CodeFrameTooLarge, c.CodeFrameTooLarge},
	}
	for _, check := range checks {
		if check.got != check.want {
			t.Errorf("%s = %v, fixtures say %v", check.name, check.got, check.want)
		}
	}
}

func TestEnvelopeFixtures(t *testing.T) {
	for _, fx := range loadV2Fixtures(t).Envelopes {
		t.Run(fx.Name, func(t *testing.T) {
			wire, err := EncodeEnvelope(fx.Envelope)
			if err != nil {
				t.Fatalf("encode: %v", err)
			}
			if string(wire) != fx.Wire {
				t.Errorf("encode:\n got %s\nwant %s", wire, fx.Wire)
			}
			decoded, err := DecodeEnvelope([]byte(fx.Wire))
			if err != nil {
				t.Fatalf("decode: %v", err)
			}
			want := fx.Envelope
			want.V = Version
			if decoded != want {
				t.Errorf("decode = %+v, want %+v", decoded, want)
			}
		})
	}
}

func TestInvalidEnvelopeFixtures(t *testing.T) {
	for _, fx := range loadV2Fixtures(t).InvalidEnvelopes {
		t.Run(fx.Name, func(t *testing.T) {
			if _, err := DecodeEnvelope([]byte(fx.Wire)); !errors.Is(err, ErrInvalidEnvelope) {
				t.Errorf("decode error = %v, want ErrInvalidEnvelope", err)
			}
		})
	}
}

func TestBinaryFixtures(t *testing.T) {
	for _, fx := range loadV2Fixtures(t).Binary {
		t.Run(fx.Name, func(t *testing.T) {
			frame := mustHex(t, fx.FrameHex)
			wire, err := EncodeClientBinary(fx.ClientID, frame)
			if err != nil {
				t.Fatalf("encode: %v", err)
			}
			if hex.EncodeToString(wire) != fx.WireHex {
				t.Errorf("encode = %x, want %s", wire, fx.WireHex)
			}
			clientID, decoded, err := DecodeClientBinary(mustHex(t, fx.WireHex))
			if err != nil {
				t.Fatalf("decode: %v", err)
			}
			if clientID != fx.ClientID || !bytes.Equal(decoded, frame) {
				t.Errorf("decode = %q %x, want %q %x", clientID, decoded, fx.ClientID, frame)
			}
		})
	}
}

func TestInvalidBinaryFixtures(t *testing.T) {
	for _, fx := range loadV2Fixtures(t).InvalidBinary {
		t.Run(fx.Name, func(t *testing.T) {
			if _, _, err := DecodeClientBinary(mustHex(t, fx.WireHex)); !errors.Is(err, ErrInvalidEnvelope) {
				t.Errorf("decode error = %v, want ErrInvalidEnvelope", err)
			}
		})
	}
}

func TestNodeStatusFixtures(t *testing.T) {
	for _, fx := range loadV2Fixtures(t).NodeStatus {
		data, err := json.Marshal(jsonrpc.Notification{
			JSONRPC: "2.0",
			Method:  MethodNodeStatus,
			Params:  NodeStatusParams{Status: fx.Status, ClientID: fx.ClientID},
		})
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		if string(data) != fx.Wire {
			t.Errorf("node status %s = %s, want %s", fx.Status, data, fx.Wire)
		}
	}
}

func TestEncodeRejectsOversizedFrames(t *testing.T) {
	payload := strings.Repeat("x", MaxFrameBytes)
	oversized := Envelope{Kind: KindMsg, ClientID: "c_1", Payload: payload}
	if _, err := EncodeEnvelope(oversized); !errors.Is(err, ErrFrameTooLarge) {
		t.Errorf("envelope error = %v, want ErrFrameTooLarge", err)
	}
	if _, err := EncodeClientBinary("c_1", []byte(payload)); !errors.Is(err, ErrFrameTooLarge) {
		t.Errorf("binary error = %v, want ErrFrameTooLarge", err)
	}
	openWithPayload := Envelope{Kind: KindOpen, ClientID: "c_1", Payload: "x"}
	if _, err := EncodeEnvelope(openWithPayload); !errors.Is(err, ErrInvalidEnvelope) {
		t.Errorf("open with payload error = %v, want ErrInvalidEnvelope", err)
	}
}

func mustHex(t *testing.T, value string) []byte {
	t.Helper()
	data, err := hex.DecodeString(value)
	if err != nil {
		t.Fatalf("decode hex %q: %v", value, err)
	}
	return data
}
