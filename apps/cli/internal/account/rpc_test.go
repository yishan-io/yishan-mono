package account_test

import (
	"context"
	"encoding/json"
	"path/filepath"
	"testing"
	"time"
	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/rpc"
)

func TestRegister_AuthRoundTripUsesTypedWireShapes(t *testing.T) {
	cfg := &config.Config{ConfigPath: filepath.Join(t.TempDir(), "credential.yaml")}
	service := account.New(cfg)
	router := rpc.NewRouter()
	service.Register(router)
	expiry := time.Now().Add(time.Hour).UTC().Format(time.RFC3339)
	payload, err := json.Marshal(cloudapi.TokenUpdate{AccessToken: "test-access", AccessTokenExpiresAt: expiry})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := router.Call(context.Background(), nil, rpc.MethodAppPersistAuthTokens, payload); err != nil {
		t.Fatal(err)
	}
	got, err := router.Call(context.Background(), nil, rpc.MethodAppGetAccessToken, nil)
	if err != nil || got != (account.AccessTokenResult{AccessToken: "test-access", AccessTokenExpiresAt: expiry}) {
		t.Fatal("access-token round trip did not preserve the typed response")
	}
	for _, method := range []string{rpc.MethodAppLogout, rpc.MethodAppReloadAuthConfig} {
		got, err := router.Call(context.Background(), nil, method, nil)
		if err != nil || got != (rpc.OKResult{OK: true}) {
			t.Fatalf("%s: acknowledgement = %#v, %v", method, got, err)
		}
	}
	status, err := router.Call(context.Background(), nil, rpc.MethodAppCheckAuthStatus, nil)
	if err != nil {
		t.Fatal(err)
	}
	wire, err := json.Marshal(status)
	if err != nil || string(wire) != `{"authenticated":false}` {
		t.Fatalf("logged-out status = %s, %v", wire, err)
	}
}
