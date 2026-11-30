package rpc

import (
	"encoding/json"
	jsonv2 "encoding/json/v2"
)

// resultOptions encode RPC results. They start from the v1 behavior (omitempty,
// time.Duration, HTML escaping, sorted map keys, invalid UTF-8 replacement)
// so the wire shape of existing results does not move, then turn off the one
// v1 default the desktop must not see: a nil slice or map is an empty list or
// object, never null.
var resultOptions = jsonv2.JoinOptions(
	json.DefaultOptionsV1(),
	jsonv2.FormatNilSliceAsNull(false),
	jsonv2.FormatNilMapAsNull(false),
)

// EncodeResult encodes one RPC result as the JSON-RPC "result" value. A nil
// result stays nil so the response omits the field as before.
func EncodeResult(result any) (any, error) {
	if result == nil {
		return nil, nil
	}
	if raw, ok := result.(json.RawMessage); ok {
		return raw, nil
	}
	encoded, err := jsonv2.Marshal(result, resultOptions)
	if err != nil {
		return nil, err
	}
	return json.RawMessage(encoded), nil
}
