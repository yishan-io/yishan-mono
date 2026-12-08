package rpc

import (
	"context"
	"encoding/json"
	"fmt"
	"testing"
	"time"

	relayprotocol "yishan/packages/relay-protocol-go"
)

// sizeLimitedTransport refuses text frames above limit like the relay does.
type sizeLimitedTransport struct {
	limit  int
	frames chan []byte
}

func (s *sizeLimitedTransport) WriteText(data []byte) error {
	if len(data) > s.limit {
		return fmt.Errorf("%w: %d bytes", relayprotocol.ErrFrameTooLarge, len(data))
	}
	s.frames <- append([]byte(nil), data...)
	return nil
}

func (s *sizeLimitedTransport) WriteBinary([]byte) error { return nil }
func (s *sizeLimitedTransport) Close() error             { return nil }

func TestDispatcher_TooLargeReplyAnswersFrameTooLarge(t *testing.T) {
	router := NewRouter()
	RegisterNoParams(router, "demo.big", func(context.Context) (string, error) {
		return string(make([]byte, 512)), nil
	}, AllowRemote)
	transport := &sizeLimitedTransport{limit: 256, frames: make(chan []byte, 1)}
	connection := NewRemoteConnection(transport)
	dispatcher := NewServer(router).NewDispatcher(connection)
	defer dispatcher.Close()

	dispatcher.Dispatch([]byte(`{"jsonrpc":"2.0","id":7,"method":"demo.big"}`))
	var response struct {
		ID    int `json:"id"`
		Error struct {
			Code int `json:"code"`
		} `json:"error"`
	}
	select {
	case frame := <-transport.frames:
		if err := json.Unmarshal(frame, &response); err != nil {
			t.Fatal(err)
		}
	case <-time.After(time.Second):
		t.Fatal("no reply")
	}
	if response.ID != 7 || response.Error.Code != relayprotocol.CodeFrameTooLarge {
		t.Fatalf("response = %+v, want frame too large for id 7", response)
	}
	if !connection.IsOpen() {
		t.Fatal("an oversized reply closed the connection")
	}
}
