package preferences_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"strings"
	"testing"
	relayprotocol "yishan/packages/relay-protocol-go"

	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/preferences"
	preferencestore "yishan/apps/cli/internal/preferences/store"
	"yishan/apps/cli/internal/rpc"
)

func preferenceTestRouter(t *testing.T) *rpc.Router {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatal(err)
	}
	service := preferences.NewService(preferences.Deps{Store: preferencestore.NewPreferences(database)})
	router := rpc.NewRouter()
	service.Register(router)
	return router
}

func TestPreferences_RPCContract(t *testing.T) {
	server := &rpc.Server{Handler: preferenceTestRouter(t)}
	cases := []struct{ method, params, want string }{
		{"preferences.get", `{"scope":"opaque","key":"key"}`, `{"found":false}`},
		{"preferences.set", `{"scope":"opaque","key":"key","value":null}`, `{"found":true,"value":null}`},
		{
			"preferences.set",
			`{"scope":"opaque","key":"key","value":{"new":true},"initializeOnly":true}`,
			`{"found":true,"value":null}`,
		},
		{"preferences.get", `{"scope":"opaque","key":"key"}`, `{"found":true,"value":null}`},
		{"preferences.set", `{"scope":"opaque","key":"key","value":[1,"two"]}`, `{"found":true,"value":[1,"two"]}`},
		{"preferences.get", `{"scope":"opaque ","key":"key"}`, `{"found":false}`},
	}
	for _, test := range cases {
		request := fmt.Sprintf(`{"jsonrpc":"2.0","id":1,"method":%q,"params":%s}`, test.method, test.params)
		response := server.HandleMessage(context.Background(), nil, []byte(request))
		if response.Error != nil {
			t.Fatal(response.Error)
		}
		encoded, err := json.Marshal(response.Result)
		if err != nil || string(encoded) != test.want {
			t.Fatalf("%s: got %s, %v; want %s", test.params, encoded, err, test.want)
		}
	}
}

func TestPreferences_Validation(t *testing.T) {
	router := preferenceTestRouter(t)
	for _, payload := range []string{
		`{}`, `{"scope":"s","key":""}`, `{"scope":"","key":"k","value":null}`,
		`{"scope":"s","key":"k"}`, `{"scope":"s","key":"k","value":`,
		`{"scope":"s","key":"k","value":true,"initializeOnly":"yes"}`,
		`{"scope":"` + strings.Repeat("s", 1024+1) + `","key":"k","value":null}`,
		`{"scope":"s","key":"` + strings.Repeat("k", 256+1) + `","value":null}`,
		`{"scope":"s","key":"k","value":"` + strings.Repeat("v", 1048576) + `"}`,
	} {
		_, err := router.Call(context.Background(), nil, "preferences.set", json.RawMessage(payload))
		if err == nil {
			t.Fatalf("accepted invalid params: %.100s", payload)
		}
	}
	for _, payload := range []string{`{}`, `{"scope":"s","key":""}`} {
		if _, err := router.Call(context.Background(), nil, "preferences.get", json.RawMessage(payload)); err == nil {
			t.Fatalf("accepted %s", payload)
		}
	}
	if _, err := router.Call(context.Background(), nil, "preferences.unknown", nil); err == nil {
		t.Fatal("accepted unknown method")
	}
}

func TestPreferences_StoredValueResponseSerialization(t *testing.T) {
	for _, raw := range []string{`{malformed}`, ``, `  `, ` null `} {
		t.Run(fmt.Sprintf("value=%q", raw), func(t *testing.T) {
			database, err := sqlite.Open(t.TempDir())
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = database.Close() })
			if err := sqlite.Migrate(database); err != nil {
				t.Fatal(err)
			}
			// Seed the exact bytes retained by the legacy migration.
			if _, err := database.Exec(
				`INSERT INTO preferences(scope,key,value) VALUES(?,?,?)`,
				"scope",
				"key",
				raw,
			); err != nil {
				t.Fatal(err)
			}
			router := rpc.NewRouter()
			preferences.NewService(preferences.Deps{Store: preferencestore.NewPreferences(database)}).Register(router)
			for _, method := range []string{preferences.MethodPreferencesGet, preferences.MethodPreferencesSet} {
				result, err := router.Call(
					context.Background(),
					nil,
					method,
					json.RawMessage(`{"scope":"scope","key":"key","value":123,"initializeOnly":true}`),
				)
				assertStoredPreferenceResponse(t, raw, result, err)
			}
		})
	}
}

func assertStoredPreferenceResponse(t *testing.T, raw string, result any, err error) {
	t.Helper()
	response := relayprotocol.Response{JSONRPC: "2.0", ID: 1}
	if json.Valid([]byte(raw)) {
		if err != nil {
			t.Fatal(err)
		}
		response.Result = result
	} else {
		if !errors.Is(err, preferencestore.ErrInvalidStored) {
			t.Fatalf("expected corrupt preference error, got %v", err)
		}
		response.Error = rpc.MapError(err)
	}
	encoded, err := json.Marshal(response)
	if err != nil {
		t.Fatalf("marshal response: %v", err)
	}
	if json.Valid([]byte(raw)) {
		if !strings.Contains(string(encoded), `"result":{"found":true,"value":null}`) {
			t.Fatalf("null missing from response: %s", encoded)
		}
	} else if !strings.Contains(string(encoded), `"error":`) || strings.Contains(string(encoded), `"result":`) {
		t.Fatalf("expected error response without result: %s", encoded)
	}
}

func TestPreferences_OnSetGetsTheStoredValue(t *testing.T) {
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatal(err)
	}
	var got []string
	service := preferences.NewService(preferences.Deps{
		Store: preferencestore.NewPreferences(database),
		OnSet: func(scope, key string, value json.RawMessage) { got = append(got, scope+"/"+key+"="+string(value)) },
	})
	ctx := context.Background()
	for _, params := range []preferences.SetParams{
		{Scope: "user", Key: "k", Value: json.RawMessage(`1`)},
		{Scope: "user", Key: "k", Value: json.RawMessage(`2`), InitializeOnly: true},
	} {
		if _, err := service.Set(ctx, params); err != nil {
			t.Fatal(err)
		}
	}
	_, _ = service.Set(ctx, preferences.SetParams{Scope: "user", Key: "k"}) // invalid: no value
	if strings.Join(got, ",") != "user/k=1,user/k=1" {
		t.Errorf("OnSet got %v, want the stored value of each successful Set", got)
	}
}
