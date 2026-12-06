package computeruse

import (
	"context"
	"runtime"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/computeruse/ocu"
)

// errUnavailable answers when the daemon has no tools dir.
var errUnavailable = apperror.New(apperror.ToolUnavailable, "computer use is not available in this daemon")

// Service installs open-computer-use and reports its state.
type Service struct {
	installer *ocu.Installer
}

// NewService serves computer use with the release kept by installer.
func NewService(installer *ocu.Installer) *Service {
	return &Service{installer: installer}
}

// Status reports the install and, on macOS, open-computer-use's grants.
func (s *Service) Status(ctx context.Context) (Status, error) {
	if s == nil {
		return Status{}, errUnavailable
	}
	status := Status{Supported: ocu.Supported(runtime.GOOS, runtime.GOARCH), Version: ocu.Version}
	install, ok := s.installer.Installed()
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

// Install installs the pinned release unless it is installed.
func (s *Service) Install(ctx context.Context) (Status, error) {
	if s == nil {
		return Status{}, errUnavailable
	}
	if _, err := s.installer.Install(ctx); err != nil {
		return Status{}, err
	}
	return s.Status(ctx)
}

// Uninstall removes every installed release.
func (s *Service) Uninstall(ctx context.Context) (Status, error) {
	if s == nil {
		return Status{}, errUnavailable
	}
	if err := s.installer.Uninstall(); err != nil {
		return Status{}, err
	}
	return s.Status(ctx)
}

// OpenPermissions opens open-computer-use's permission onboarding.
func (s *Service) OpenPermissions(ctx context.Context) error {
	if s == nil {
		return errUnavailable
	}
	install, ok := s.installer.Installed()
	if !ok {
		return ocu.ErrNotInstalled
	}
	return install.OpenPermissions(ctx)
}
