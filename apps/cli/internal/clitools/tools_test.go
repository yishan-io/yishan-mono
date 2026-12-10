package clitools

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	clidetector "yishan/apps/cli/internal/clitools/detect"
	clitoolinstall "yishan/apps/cli/internal/clitools/install"
	"yishan/apps/cli/internal/rpc"
)

func TestCLIToolListStatuses_OptionalRefreshParams(t *testing.T) {
	previous := detectors
	detectors = nil
	t.Cleanup(func() { detectors = previous })
	router := rpc.NewRouter()
	Register(router)
	for _, params := range []json.RawMessage{nil, json.RawMessage(`{}`), json.RawMessage(`{"refresh":true}`)} {
		got, err := router.Call(context.Background(), nil, rpc.MethodCLIToolListStatuses, params)
		if err != nil || len(got.([]clidetector.Status)) != 0 {
			t.Fatalf("params %s: result = %#v, %v", params, got, err)
		}
	}
	_, err := router.Call(context.Background(), nil, rpc.MethodCLIToolListStatuses,
		json.RawMessage(`{"refresh":"yes"}`))
	if mapped := rpc.MapError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
		t.Fatalf("invalid refresh: %v", err)
	}
}

func TestInstallRejectsUnknownTool(t *testing.T) {
	t.Parallel()

	_, err := install(context.Background(), "unknown-tool")
	if err == nil || !strings.Contains(err.Error(), "unknown CLI tool") {
		t.Fatalf("expected unknown CLI tool error, got %v", err)
	}
}

func TestUninstallRejectsUnknownTool(t *testing.T) {
	t.Parallel()

	_, err := uninstall(context.Background(), "unknown-tool")
	if err == nil || !strings.Contains(err.Error(), "unknown CLI tool") {
		t.Fatalf("expected unknown CLI tool error, got %v", err)
	}
}

func TestUninstallRejectsUnsupportedUninstall(t *testing.T) {
	withCLIToolInstallSeams(t, newInstallers(stubCLIToolInstaller{toolID: "fixed", noUninstall: true}),
		func(_ context.Context, toolID string) (clidetector.Status, error) {
			return clidetector.Status{ToolID: toolID}, nil
		})
	_, err := uninstall(context.Background(), "fixed")
	if err == nil || !strings.Contains(err.Error(), "uninstall is not supported") {
		t.Fatalf("expected unsupported uninstall error, got %v", err)
	}
}

func TestPiIsNotInstallable(t *testing.T) {
	t.Parallel()

	if _, err := install(context.Background(), "pi"); err == nil || !strings.Contains(err.Error(), "unknown CLI tool") {
		t.Fatalf("installing pi: %v", err)
	}
}

type stubCLIToolInstaller struct {
	toolID      string
	installFunc func(context.Context) error
	noUninstall bool
}

func (s stubCLIToolInstaller) ToolID() string { return s.toolID }
func (s stubCLIToolInstaller) Install(ctx context.Context) error {
	return s.installFunc(ctx)
}
func (s stubCLIToolInstaller) Uninstall(context.Context) error { return nil }
func (s stubCLIToolInstaller) SupportsUninstall() bool         { return !s.noUninstall }

func TestInstallReturnsTheFreshStatusWithTheCallersContext(t *testing.T) {
	ctx := context.WithValue(context.Background(), struct{ name string }{"test"}, "value")
	var installedWith context.Context
	statusCalls := 0
	withCLIToolInstallSeams(t,
		newInstallers(stubCLIToolInstaller{toolID: "tool", installFunc: func(got context.Context) error {
			installedWith = got
			return nil
		}}),
		func(_ context.Context, toolID string) (clidetector.Status, error) {
			statusCalls++
			return clidetector.Status{ToolID: toolID, Installed: true}, nil
		})
	status, err := install(ctx, "tool")
	if err != nil || !status.Installed || statusCalls != 1 {
		t.Fatalf("install = %+v, %v; status calls: %d", status, err, statusCalls)
	}
	if installedWith != ctx {
		t.Fatal("the installer did not get the caller's context")
	}
}

func TestInstallFailureReturnsTheErrorWithoutAStatus(t *testing.T) {
	installErr := errors.New("install failed")
	statusCalls := 0
	withCLIToolInstallSeams(t,
		newInstallers(stubCLIToolInstaller{
			toolID:      "tool",
			installFunc: func(context.Context) error { return installErr },
		}),
		func(_ context.Context, toolID string) (clidetector.Status, error) {
			statusCalls++
			return clidetector.Status{ToolID: toolID}, nil
		})
	if _, err := install(context.Background(), "tool"); !errors.Is(err, installErr) || statusCalls != 0 {
		t.Fatalf("install error = %v, status calls = %d", err, statusCalls)
	}
}

func withCLIToolInstallSeams(
	t *testing.T,
	installers map[string]clitoolinstall.Installer,
	statusLookup func(context.Context, string) (clidetector.Status, error),
) {
	t.Helper()
	originalInstallers := toolInstallers
	originalStatusLookup := statusAfterInstall
	toolInstallers = installers
	statusAfterInstall = statusLookup
	t.Cleanup(func() {
		toolInstallers = originalInstallers
		statusAfterInstall = originalStatusLookup
	})
}

func newInstallers(installers ...clitoolinstall.Installer) map[string]clitoolinstall.Installer {
	byID := make(map[string]clitoolinstall.Installer, len(installers))
	for _, installer := range installers {
		byID[installer.ToolID()] = installer
	}
	return byID
}
