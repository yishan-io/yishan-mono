package relayprotocol

// Relay-specific JSON-RPC error codes, the same as apps/relay-worker/src/protocol.ts.
const (
	// CodeNodeOffline answers a client request while the daemon is not connected.
	CodeNodeOffline = -32002
	// CodeFrameTooLarge answers a request whose frame or reply is above the
	// relay frame limits (MaxClientFrameBytes, MaxFrameBytes).
	CodeFrameTooLarge = -32003
)
