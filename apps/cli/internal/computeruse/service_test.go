package computeruse

import (
	"context"
	"errors"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/computeruse/ocu"
)

func TestStatus_NotInstalled(t *testing.T) {
	service := NewService(ocu.NewInstaller(filepath.Join(t.TempDir(), ocu.ServerName)))

	status, err := service.Status(context.Background())
	if err != nil {
		t.Fatalf("Status: %v", err)
	}
	if status.Installed || status.Version != ocu.Version || status.Permissions != nil {
		t.Fatalf("Status = %+v, want not installed at %s", status, ocu.Version)
	}
}

func TestOpenPermissions_NeedsInstall(t *testing.T) {
	service := NewService(ocu.NewInstaller(filepath.Join(t.TempDir(), ocu.ServerName)))

	if err := service.OpenPermissions(context.Background()); !errors.Is(err, ocu.ErrNotInstalled) {
		t.Fatalf("OpenPermissions error = %v, want ErrNotInstalled", err)
	}
}

func TestService_NilIsUnavailable(t *testing.T) {
	var service *Service
	if _, err := service.Status(context.Background()); !errors.Is(err, errUnavailable) {
		t.Fatalf("Status error = %v, want errUnavailable", err)
	}
	if _, err := service.Install(context.Background()); !errors.Is(err, errUnavailable) {
		t.Fatalf("Install error = %v, want errUnavailable", err)
	}
}
