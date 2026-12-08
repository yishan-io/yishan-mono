package relayprotocol

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// ErrInvalidEnvelope reports a v2 envelope or binary frame that breaks the
// protocol rules.
var ErrInvalidEnvelope = errors.New("invalid relay envelope")

// ErrFrameTooLarge reports a frame above MaxFrameBytes.
var ErrFrameTooLarge = errors.New("relay frame too large")

// clientIDTerminator ends the client id in a v2 binary frame.
const clientIDTerminator = 0x00

// EncodeEnvelope validates env and encodes it with the canonical field order.
// It sets V to ProtocolVersion. Like JavaScript's JSON.stringify, it does not
// escape HTML characters, so both implementations produce the same bytes.
func EncodeEnvelope(env Envelope) ([]byte, error) {
	env.V = ProtocolVersion
	if err := validateEnvelope(env); err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	encoder := json.NewEncoder(&buf)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(env); err != nil {
		return nil, fmt.Errorf("encode relay envelope: %w", err)
	}
	data := bytes.TrimSuffix(buf.Bytes(), []byte("\n"))
	if len(data) > MaxFrameBytes {
		return nil, fmt.Errorf("%w: %d bytes", ErrFrameTooLarge, len(data))
	}
	return data, nil
}

// DecodeEnvelope parses and validates one v2 envelope. Unknown fields are
// ignored.
func DecodeEnvelope(data []byte) (Envelope, error) {
	var wire struct {
		V        int          `json:"v"`
		Kind     EnvelopeKind `json:"kind"`
		ClientID string       `json:"clientId"`
		Payload  *string      `json:"payload"`
	}
	if err := json.Unmarshal(data, &wire); err != nil {
		return Envelope{}, fmt.Errorf("%w: %w", ErrInvalidEnvelope, err)
	}
	if wire.Kind == KindMsg && wire.Payload == nil {
		return Envelope{}, fmt.Errorf("%w: msg without payload", ErrInvalidEnvelope)
	}
	if wire.Kind != KindMsg && wire.Payload != nil {
		return Envelope{}, fmt.Errorf("%w: %s with payload", ErrInvalidEnvelope, wire.Kind)
	}
	env := Envelope{V: wire.V, Kind: wire.Kind, ClientID: wire.ClientID}
	if wire.Payload != nil {
		env.Payload = *wire.Payload
	}
	if err := validateEnvelope(env); err != nil {
		return Envelope{}, err
	}
	return env, nil
}

func validateEnvelope(env Envelope) error {
	if env.V != ProtocolVersion {
		return fmt.Errorf("%w: version %d", ErrInvalidEnvelope, env.V)
	}
	switch env.Kind {
	case KindOpen, KindClose:
		if env.Payload != "" {
			return fmt.Errorf("%w: %s with payload", ErrInvalidEnvelope, env.Kind)
		}
	case KindMsg:
		if env.Payload == "" {
			return fmt.Errorf("%w: msg without payload", ErrInvalidEnvelope)
		}
	default:
		return fmt.Errorf("%w: kind %q", ErrInvalidEnvelope, env.Kind)
	}
	return ValidateClientID(env.ClientID)
}

// ValidateClientID checks that id is a usable client id: non-empty, at most
// MaxClientIDLength bytes, and printable ASCII without spaces.
func ValidateClientID(id string) error {
	if id == "" || len(id) > MaxClientIDLength {
		return fmt.Errorf("%w: client id length %d", ErrInvalidEnvelope, len(id))
	}
	if strings.IndexFunc(id, func(r rune) bool { return r <= ' ' || r > '~' }) >= 0 {
		return fmt.Errorf("%w: client id %q has invalid characters", ErrInvalidEnvelope, id)
	}
	return nil
}

// EncodeClientBinary prefixes a client's binary frame with its client id:
// [client id][0x00][frame].
func EncodeClientBinary(clientID string, frame []byte) ([]byte, error) {
	if err := ValidateClientID(clientID); err != nil {
		return nil, err
	}
	if len(frame) == 0 {
		return nil, fmt.Errorf("%w: empty binary frame", ErrInvalidEnvelope)
	}
	data := make([]byte, 0, len(clientID)+1+len(frame))
	data = append(data, clientID...)
	data = append(data, clientIDTerminator)
	data = append(data, frame...)
	if len(data) > MaxFrameBytes {
		return nil, fmt.Errorf("%w: %d bytes", ErrFrameTooLarge, len(data))
	}
	return data, nil
}

// DecodeClientBinary splits a v2 binary frame into its client id and the
// original frame (a sub-slice of data, not copied).
func DecodeClientBinary(data []byte) (clientID string, frame []byte, err error) {
	end := bytes.IndexByte(data, clientIDTerminator)
	if end < 0 {
		return "", nil, fmt.Errorf("%w: binary frame without client id terminator", ErrInvalidEnvelope)
	}
	clientID = string(data[:end])
	if err := ValidateClientID(clientID); err != nil {
		return "", nil, err
	}
	frame = data[end+1:]
	if len(frame) == 0 {
		return "", nil, fmt.Errorf("%w: empty binary frame", ErrInvalidEnvelope)
	}
	return clientID, frame, nil
}
