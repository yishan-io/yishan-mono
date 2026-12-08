package rpc

import (
	"time"

	"github.com/gorilla/websocket"
)

const websocketWriteTimeout = 5 * time.Second

// socketTransport is the Transport of a local WebSocket client.
type socketTransport struct {
	conn *websocket.Conn
}

func (s socketTransport) WriteText(data []byte) error {
	return s.write(websocket.TextMessage, data)
}

func (s socketTransport) WriteBinary(data []byte) error {
	return s.write(websocket.BinaryMessage, data)
}

func (s socketTransport) write(messageType int, data []byte) error {
	if err := s.conn.SetWriteDeadline(time.Now().Add(websocketWriteTimeout)); err != nil {
		return err
	}
	defer func() { _ = s.conn.SetWriteDeadline(time.Time{}) }()
	return s.conn.WriteMessage(messageType, data)
}

func (s socketTransport) Close() error {
	return s.conn.Close()
}
