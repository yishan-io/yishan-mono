package clitools

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	clidetector "yishan/apps/cli/internal/agent/catalog/detect"
	clitoolinstall "yishan/apps/cli/internal/agent/catalog/install"
	"yishan/apps/cli/internal/rpc"
)

func TestCLIToolListStatuses_OptionalRefreshParams(t *testing.T) {
	previous := cliToolDetectors
	cliToolDetectors = nil
	t.Cleanup(func() { cliToolDetectors = previous })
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
	if mapped := rpc.MapRPCError(err); mapped == nil || mapped.Code != rpc.CodeInvalidParams {
		t.Fatalf("invalid refresh: %v", err)
	}
}

func TestInstallCLIToolRejectsUnknownTool(t *testing.T) {
	t.Parallel()

	_, err := installCLITool(context.Background(), "unknown-tool")
	if err == nil || !strings.Contains(err.Error(), "unknown CLI tool") {
		t.Fatalf("expected unknown CLI tool error, got %v", err)
	}
}

func TestUninstallCLIToolRejectsUnknownTool(t *testing.T) {
	t.Parallel()

	_, err := uninstallCLITool(context.Background(), "unknown-tool")
	if err == nil || !strings.Contains(err.Error(), "unknown CLI tool") {
		t.Fatalf("expected unknown CLI tool error, got %v", err)
	}
}

func TestUninstallCLIToolRejectsUnsupportedUninstall(t *testing.T) {
	t.Parallel()

	// pi has no uninstall path; this must not touch the filesystem.
	_, err := uninstallCLITool(context.Background(), "pi")
	if err == nil || !strings.Contains(err.Error(), "uninstall is not supported") {
		t.Fatalf("expected unsupported uninstall error, got %v", err)
	}
}

type stubCLIToolInstaller struct {
	toolID      string
	installFunc func(context.Context) error
}

func (s stubCLIToolInstaller) ToolID() string { return s.toolID }
func (s stubCLIToolInstaller) Install(ctx context.Context) error {
	return s.installFunc(ctx)
}
func (s stubCLIToolInstaller) Uninstall(context.Context) error { return nil }
func (s stubCLIToolInstaller) SupportsUninstall() bool         { return true }

func TestInstallCLITool_PiSuccessRunsManagedSetupWithExactContext(t *testing.T) {
	ctx := context.WithValue(context.Background(), struct{ name string }{"test"}, "value")
	installCalls := 0
	setupCalls := 0
	statusCalls := 0
	withCLIToolInstallSeams(
		t,
		newInstallers(
			stubCLIToolInstaller{toolID: clitoolinstall.PiToolID, installFunc: func(got context.Context) error {
				installCalls++
				if got != ctx {
					t.Fatal("installer did not receive exact context")
				}
				return nil
			}},
		),
		func(got context.Context) error {
			setupCalls++
			if got != ctx {
				t.Fatal("managed setup did not receive exact context")
			}
			return nil
		},
		func(toolID string) (clidetector.Status, error) {
			statusCalls++
			return clidetector.Status{ToolID: toolID}, nil
		},
	)

	if _, err := installCLITool(ctx, clitoolinstall.PiToolID); err != nil {
		t.Fatalf("installCLITool: %v", err)
	}
	if installCalls != 1 || setupCalls != 1 || statusCalls != 1 {
		t.Fatalf("calls = installer:%d setup:%d status:%d, want 1 each", installCalls, setupCalls, statusCalls)
	}
}

func TestInstallCLITool_NonPiSkipsManagedSetup(t *testing.T) {
	setupCalls := 0
	withCLIToolInstallSeams(
		t,
		newInstallers(
			stubCLIToolInstaller{toolID: "other", installFunc: func(context.Context) error { return nil }},
		),
		func(context.Context) error { setupCalls++; return nil },
		func(toolID string) (clidetector.Status, error) { return clidetector.Status{ToolID: toolID}, nil },
	)

	if _, err := installCLITool(context.Background(), "other"); err != nil {
		t.Fatalf("installCLITool: %v", err)
	}
	if setupCalls != 0 {
		t.Fatalf("managed setup called %d times, want 0", setupCalls)
	}
}

func TestInstallCLITool_InstallerFailureSkipsSetupAndReturnsOriginalError(t *testing.T) {
	installErr := errors.New("install failed")
	setupCalls := 0
	statusCalls := 0
	withCLIToolInstallSeams(
		t,
		newInstallers(
			stubCLIToolInstaller{
				toolID:      clitoolinstall.PiToolID,
				installFunc: func(context.Context) error { return installErr },
			},
		),
		func(context.Context) error { setupCalls++; return nil },
		func(string) (clidetector.Status, error) { statusCalls++; return clidetector.Status{}, nil },
	)

	_, err := installCLITool(context.Background(), clitoolinstall.PiToolID)
	if err != installErr {
		t.Fatalf("error = %v, want original %v", err, installErr)
	}
	if setupCalls != 0 || statusCalls != 0 {
		t.Fatalf("calls = setup:%d status:%d, want 0", setupCalls, statusCalls)
	}
}

func TestInstallCLITool_CanceledContextReachesManagedSetup(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	withCLIToolInstallSeams(
		t,
		newInstallers(
			stubCLIToolInstaller{
				toolID:      clitoolinstall.PiToolID,
				installFunc: func(context.Context) error { return nil },
			},
		),
		func(got context.Context) error {
			if got != ctx || !errors.Is(got.Err(), context.Canceled) {
				t.Fatalf("setup context = %v, want canceled original context", got.Err())
			}
			return nil
		},
		func(toolID string) (clidetector.Status, error) { return clidetector.Status{ToolID: toolID}, nil },
	)

	if _, err := installCLITool(ctx, clitoolinstall.PiToolID); err != nil {
		t.Fatalf("installCLITool: %v", err)
	}
}

func TestInstallCLITool_ManagedSetupFailurePropagatesAndSkipsStatus(t *testing.T) {
	setupErr := errors.New("setup failed")
	statusCalls := 0
	withCLIToolInstallSeams(
		t,
		newInstallers(
			stubCLIToolInstaller{
				toolID:      clitoolinstall.PiToolID,
				installFunc: func(context.Context) error { return nil },
			},
		),
		func(context.Context) error { return setupErr },
		func(string) (clidetector.Status, error) { statusCalls++; return clidetector.Status{}, nil },
	)

	_, err := installCLITool(context.Background(), clitoolinstall.PiToolID)
	if !errors.Is(err, setupErr) || !strings.Contains(err.Error(), "set up default Pi extensions") {
		t.Fatalf("error = %v, want contextual setup error", err)
	}
	if statusCalls != 0 {
		t.Fatalf("status lookup called %d times, want 0", statusCalls)
	}
}

func withCLIToolInstallSeams(
	t *testing.T,
	installers map[string]clitoolinstall.Installer,
	managedSetup func(context.Context) error,
	statusLookup func(string) (clidetector.Status, error),
) {
	t.Helper()
	originalInstallers := cliToolInstallers
	originalManagedSetup := ensureDefaultPiExtensionSetup
	originalStatusLookup := findCLIToolStatusAfterInstall
	cliToolInstallers = installers
	ensureDefaultPiExtensionSetup = managedSetup
	findCLIToolStatusAfterInstall = statusLookup
	t.Cleanup(func() {
		cliToolInstallers = originalInstallers
		ensureDefaultPiExtensionSetup = originalManagedSetup
		findCLIToolStatusAfterInstall = originalStatusLookup
	})
}

func newInstallers(installers ...clitoolinstall.Installer) map[string]clitoolinstall.Installer {
	byID := make(map[string]clitoolinstall.Installer, len(installers))
	for _, installer := range installers {
		byID[installer.ToolID()] = installer
	}
	return byID
}
