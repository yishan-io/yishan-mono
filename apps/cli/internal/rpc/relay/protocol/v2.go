// Package protocol owns the relay wire protocol v2 between the daemon and the
// relay Worker (apps/relay-worker): the multiplexing envelope, the client
// binary frame prefix, webhook event frames (v2_events.go), the heartbeat
// frames, and the relay error and close codes.
//
// It holds wire types, constants, encoding helpers and the fixture tests only.
// Connection state, reconnects and token handling stay in package relay.
package protocol

// Relay protocol v2: the daemon holds one WebSocket to the relay, and every
// client connected to that daemon is multiplexed over it. The relay wraps each
// client text frame in an Envelope and prefixes each client binary frame with
// the client id. The envelope payload is opaque to the relay: it never parses
// or logs it, so it can later carry ciphertext without changing the envelope.
//
// The canonical wire examples live in packages/relay-protocol/v2-fixtures.json
// (repo root) and are shared with the TypeScript implementation
// (apps/relay-worker/src/protocol.ts).

// Version is the relay protocol version the daemon announces with the
// QueryParam query parameter on /ws.
const Version = 2

// QueryParam is the /ws query parameter that carries Version.
const QueryParam = "protocol"

// EnvelopeKind tells what a daemon-side envelope means.
type EnvelopeKind string

// Envelope kinds.
const (
	// KindOpen announces a newly connected client.
	KindOpen EnvelopeKind = "open"
	// KindMsg carries one text frame to or from a client.
	KindMsg EnvelopeKind = "msg"
	// KindClose announces that a client is gone (relay to daemon), or asks
	// the relay to disconnect a client (daemon to relay).
	KindClose EnvelopeKind = "close"
)

// KindEvent and KindEventAck (v2_events.go) are not client envelopes: they
// carry webhook events and their acks, and have their own decoders.

// Envelope is one text frame between the relay and the daemon.
type Envelope struct {
	V        int          `json:"v"`
	Kind     EnvelopeKind `json:"kind"`
	ClientID string       `json:"clientId"`
	// Payload is the client's original frame. Set only for KindMsg.
	Payload string `json:"payload,omitempty"`
}

// Frame size limits. Cloudflare Durable Objects accept received WebSocket
// messages up to 32 MiB; v2 has no chunking, so larger frames are errors.
const (
	// MaxFrameBytes is the largest frame, envelope included, either side may
	// send to the relay.
	MaxFrameBytes = 32 << 20
	// MaxClientFrameBytes is the largest frame a client may send to the
	// relay. It keeps every wrapped client frame below MaxFrameBytes.
	MaxClientFrameBytes = 1 << 20
	// MaxClientIDLength bounds client ids so they fit a Durable Object
	// WebSocket tag (256 characters).
	MaxClientIDLength = 64
)

// Relay messages that are not wrapped in an envelope.
const (
	// MethodNodeStatus is the notification the relay sends to clients when
	// the daemon comes online or goes offline.
	MethodNodeStatus = "relay.nodeStatus"
	// MethodAuth is reserved for in-connection token renewal. Not
	// implemented in v2.
	MethodAuth = "relay.auth"
)

// Heartbeat frames. The daemon and clients send PingFrame; the relay answers
// PongFrame without waking the Durable Object. The relay matches the exact
// text, so senders must not re-encode these frames.
const (
	PingFrame = `{"jsonrpc":"2.0","method":"relay.ping"}`
	PongFrame = `{"jsonrpc":"2.0","method":"relay.pong"}`
)

// NodeStatus is the params.status value of MethodNodeStatus.
type NodeStatus string

// Node statuses.
const (
	NodeStatusOnline  NodeStatus = "online"
	NodeStatusOffline NodeStatus = "offline"
)

// NodeStatusParams is the params object of MethodNodeStatus. ClientID tells
// the client the id the relay gave it (useful in logs on both ends).
type NodeStatusParams struct {
	Status   NodeStatus `json:"status"`
	ClientID string     `json:"clientId"`
}

// WebSocket close codes the relay uses (private-use range 4000–4999).
const (
	// CloseReplaced closes a daemon connection when the same node connects
	// again.
	CloseReplaced = 4000
	// CloseUpgradeRequired closes a daemon connection that does not announce
	// Version (an old daemon).
	CloseUpgradeRequired = 4426
)
