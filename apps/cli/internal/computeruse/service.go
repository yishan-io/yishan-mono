package computeruse

import (
	"context"
	"runtime"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/computeruse/ocu"
	"yishan/apps/cli/internal/preferences"
)

// errUnavailable answers when the daemon has no tools dir.
var errUnavailable = apperror.New(apperror.ToolUnavailable, "computer use is not available in this daemon")

// Deps are what the service needs.
type Deps struct {
	// Installer keeps the open-computer-use release.
	Installer *ocu.Installer
	// Preferences holds the computer use setting.
	Preferences preferences.Store
}

// Service installs open-computer-use, keeps the computer use setting and
// reports their state.
type Service struct {
	deps Deps
}

// NewService builds the service.
func NewService(deps Deps) *Service {
	return &Service{deps: deps}
}

// Status reports the install and, on macOS, open-computer-use's grants.
func (s *Service) Status(ctx context.Context) (Status, error) {
	if s == nil {
		return Status{}, errUnavailable
	}
	stored, err := s.loadSetting(ctx)
	if err != nil {
		return Status{}, err
	}
	status := Status{
		Supported: ocu.Supported(runtime.GOOS, runtime.GOARCH), Enabled: stored.Enabled, Version: ocu.Version,
	}
	install, ok := s.deps.Installer.Installed()
	if !ok {
		return status, nil
	}
	status.Installed, status.BinaryPath = true, install.Binary
	if install.App == "" {
		return status, nil
	}
	perms, _, err := install.Doctor(ctx)
	if err != nil {
		status.PermissionsError = err.Error()
		return status, nil
	}
	status.Permissions = &Permissions{Accessibility: perms.Accessibility, ScreenRecording: perms.ScreenRecording}
	return status, nil
}

// SetEnabled turns computer use on or off. Turning it on installs the
// release first and stays off when that fails; turning it off keeps the
// release installed.
func (s *Service) SetEnabled(ctx context.Context, params SetEnabledParams) (Status, error) {
	if s == nil {
		return Status{}, errUnavailable
	}
	if params.Enabled {
		if _, err := s.deps.Installer.Install(ctx); err != nil {
			return Status{}, err
		}
	}
	if err := s.saveSetting(ctx, setting{Enabled: params.Enabled}); err != nil {
		return Status{}, err
	}
	return s.Status(ctx)
}

// Uninstall turns computer use off and removes every installed release.
func (s *Service) Uninstall(ctx context.Context) (Status, error) {
	if s == nil {
		return Status{}, errUnavailable
	}
	if err := s.saveSetting(ctx, setting{}); err != nil {
		return Status{}, err
	}
	if err := s.deps.Installer.Uninstall(); err != nil {
		return Status{}, err
	}
	return s.Status(ctx)
}

// OpenPermissions opens open-computer-use's permission onboarding.
func (s *Service) OpenPermissions(ctx context.Context) error {
	if s == nil {
		return errUnavailable
	}
	install, ok := s.deps.Installer.Installed()
	if !ok {
		return ocu.ErrNotInstalled
	}
	return install.OpenPermissions(ctx)
}
