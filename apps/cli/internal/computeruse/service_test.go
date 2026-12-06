package computeruse

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"yishan/apps/cli/internal/computeruse/ocu"
)

func TestStatus_OffAndNotInstalled(t *testing.T) {
	service, _ := newTestService(t)

	status, err := service.Status(context.Background())
	if err != nil {
		t.Fatalf("Status: %v", err)
	}
	if status.Enabled || status.Installed || status.Version != ocu.Version || status.Permissions != nil {
		t.Fatalf("Status = %+v, want off and not installed at %s", status, ocu.Version)
	}
}

func TestSetEnabled_StaysOffWhenInstallFails(t *testing.T) {
	service, _ := newTestService(t)

	if _, err := service.SetEnabled(context.Background(), SetEnabledParams{Enabled: true}); err == nil {
		t.Fatal("SetEnabled succeeded without a reachable release")
	}
	status, err := service.Status(context.Background())
	if err != nil || status.Enabled {
		t.Fatalf("Status = %+v, %v; want off", status, err)
	}
}

func TestSetEnabled_TogglesTheBuiltinServer(t *testing.T) {
	service, installer := newTestService(t)
	binary := fakeInstall(t, installer)
	ctx := context.Background()
	if servers := service.MCPServers(ctx); servers != nil {
		t.Fatalf("MCPServers while off = %v, want none", servers)
	}

	if _, err := service.SetEnabled(ctx, SetEnabledParams{Enabled: true}); err != nil {
		t.Fatalf("SetEnabled(true): %v", err)
	}
	var config serverConfig
	if err := json.Unmarshal(service.MCPServers(ctx)[ocu.ServerName], &config); err != nil {
		t.Fatalf("decode built-in server: %v", err)
	}
	if config.Command != binary || len(config.Args) != 1 || config.Args[0] != "mcp" {
		t.Fatalf("built-in server = %+v, want %s mcp", config, binary)
	}

	if _, err := service.SetEnabled(ctx, SetEnabledParams{Enabled: false}); err != nil {
		t.Fatalf("SetEnabled(false): %v", err)
	}
	if servers := service.MCPServers(ctx); servers != nil {
		t.Fatalf("MCPServers after turning off = %v, want none", servers)
	}
	if _, ok := installer.Installed(); !ok {
		t.Fatal("turning off removed the release")
	}
}

func TestUninstall_TurnsOffAndRemoves(t *testing.T) {
	service, installer := newTestService(t)
	fakeInstall(t, installer)
	ctx := context.Background()
	if _, err := service.SetEnabled(ctx, SetEnabledParams{Enabled: true}); err != nil {
		t.Fatal(err)
	}

	status, err := service.Uninstall(ctx)
	if err != nil {
		t.Fatalf("Uninstall: %v", err)
	}
	if status.Enabled || status.Installed {
		t.Fatalf("Status = %+v, want off and not installed", status)
	}
}

func TestOpenPermissions_NeedsInstall(t *testing.T) {
	service, _ := newTestService(t)

	if err := service.OpenPermissions(context.Background()); !errors.Is(err, ocu.ErrNotInstalled) {
		t.Fatalf("OpenPermissions error = %v, want ErrNotInstalled", err)
	}
}

func TestService_NilIsUnavailable(t *testing.T) {
	var service *Service
	if _, err := service.Status(context.Background()); !errors.Is(err, errUnavailable) {
		t.Fatalf("Status error = %v, want errUnavailable", err)
	}
	if service.MCPServers(context.Background()) != nil {
		t.Fatal("nil service lists a server")
	}
}
