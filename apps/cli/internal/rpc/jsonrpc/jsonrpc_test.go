package jsonrpc

import (
	"bytes"
	"encoding/json"
	"testing"
)

// TestJSONRPCEnvelopeRoundTrip verifies the JSON-RPC envelopes keep their wire shape.
func TestJSONRPCEnvelopeRoundTrip(t *testing.T) {
	req := Request{
		JSONRPC: "2.0",
		ID:      json.RawMessage(`"req-1"`),
		Method:  "test.ping",
		Params:  json.RawMessage(`{"organizationId":"org"}`),
	}
	data, err := json.Marshal(req)
	if err != nil {
		t.Fatalf("marshal request: %v", err)
	}
	var back Request
	if err := json.Unmarshal(data, &back); err != nil {
		t.Fatalf("unmarshal request: %v", err)
	}
	if string(back.ID) != `"req-1"` || back.Method != req.Method || string(back.Params) != string(req.Params) {
		t.Errorf("request round trip mismatch: %+v", back)
	}

	notif := Notification{JSONRPC: "2.0", Method: "test.ping", Params: map[string]any{"seq": 1}}
	data, err = json.Marshal(notif)
	if err != nil {
		t.Fatalf("marshal notification: %v", err)
	}
	if !bytes.Contains(data, []byte(`"method":"test.ping"`)) {
		t.Errorf("notification wire shape changed: %s", data)
	}

	resp := Response{JSONRPC: "2.0", ID: "req-1", Result: map[string]bool{"ok": true}}
	data, err = json.Marshal(resp)
	if err != nil {
		t.Fatalf("marshal response: %v", err)
	}
	if !bytes.Contains(data, []byte(`"result":{"ok":true}`)) {
		t.Errorf("response payload wire shape changed: %s", data)
	}

	rpcErr := Error{Code: -32000, Message: "boom"}
	data, err = json.Marshal(rpcErr)
	if err != nil {
		t.Fatalf("marshal rpc error: %v", err)
	}
	if !bytes.Contains(data, []byte(`"code":-32000`)) || bytes.Contains(data, []byte(`"data"`)) {
		t.Errorf("rpc error wire shape changed: %s", data)
	}
}
