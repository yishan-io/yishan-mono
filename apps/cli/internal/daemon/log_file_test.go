package daemon

import (
	"path/filepath"
	"testing"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/logging"

	"github.com/spf13/viper"
)

func TestAccountLogFilePath_UsesAccountPathAfterUserIDResolves(t *testing.T) {
	credentialPath := filepath.Join(t.TempDir(), "credential.yaml")
	if err := config.UpdateFile(credentialPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyUserID, "user_123")
	}); err != nil {
		t.Fatalf("seed credential: %v", err)
	}
	profileLogPath, err := daemonruntime.ProfileLogFilePath(credentialPath)
	if err != nil {
		t.Fatalf("daemonruntime.ProfileLogFilePath: %v", err)
	}

	got, err := accountLogFilePath(RunConfig{LogFilePath: profileLogPath}, credentialPath)
	if err != nil {
		t.Fatalf("accountLogFilePath: %v", err)
	}
	want := filepath.Join(
		filepath.Dir(credentialPath),
		config.AccountDirName,
		"user_123",
		"logs",
		"runtime.log",
	)
	if got != want {
		t.Fatalf("runtime log path = %q, want %q", got, want)
	}
}

func TestAccountLogFilePath_PreservesCustomPath(t *testing.T) {
	credentialPath := filepath.Join(t.TempDir(), "credential.yaml")
	if err := config.UpdateFile(credentialPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyUserID, "user_123")
	}); err != nil {
		t.Fatalf("seed credential: %v", err)
	}
	customPath := filepath.Join(t.TempDir(), "custom.log")

	got, err := accountLogFilePath(RunConfig{
		LogFilePath:      customPath,
		HasCustomLogFile: true,
	}, credentialPath)
	if err != nil {
		t.Fatalf("accountLogFilePath: %v", err)
	}
	if got != customPath {
		t.Fatalf("runtime log path = %q, want custom path %q", got, customPath)
	}
}

func TestAccountLogFilePath_KeepsProfilePathWithoutUserID(t *testing.T) {
	credentialPath := filepath.Join(t.TempDir(), "credential.yaml")
	profileLogPath, err := daemonruntime.ProfileLogFilePath(credentialPath)
	if err != nil {
		t.Fatalf("daemonruntime.ProfileLogFilePath: %v", err)
	}

	got, err := accountLogFilePath(RunConfig{LogFilePath: profileLogPath}, credentialPath)
	if err != nil {
		t.Fatalf("accountLogFilePath: %v", err)
	}
	if got != profileLogPath {
		t.Fatalf("runtime log path = %q, want profile path %q", got, profileLogPath)
	}
}

func TestAccountLogFilePath_KeepsProfilePathForUnsafeUserID(t *testing.T) {
	credentialPath := filepath.Join(t.TempDir(), "credential.yaml")
	if err := config.UpdateFile(credentialPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyUserID, "../../another-profile")
	}); err != nil {
		t.Fatalf("seed credential: %v", err)
	}
	profileLogPath, err := daemonruntime.ProfileLogFilePath(credentialPath)
	if err != nil {
		t.Fatalf("daemonruntime.ProfileLogFilePath: %v", err)
	}

	got, err := accountLogFilePath(RunConfig{LogFilePath: profileLogPath}, credentialPath)
	if err != nil {
		t.Fatalf("accountLogFilePath: %v", err)
	}
	if got != profileLogPath {
		t.Fatalf("runtime log path = %q, want profile path %q", got, profileLogPath)
	}
}

func TestSwitchToAccountLog_ChangesWriterAfterAccountResolution(t *testing.T) {
	credentialPath := filepath.Join(t.TempDir(), "credential.yaml")
	if err := config.UpdateFile(credentialPath, func(cfg *viper.Viper) {
		cfg.Set(config.KeyUserID, "user_123")
	}); err != nil {
		t.Fatalf("seed credential: %v", err)
	}
	profileLogPath, err := daemonruntime.ProfileLogFilePath(credentialPath)
	if err != nil {
		t.Fatalf("daemonruntime.ProfileLogFilePath: %v", err)
	}
	writer, err := logging.NewFileWriter(logging.FileWriterConfig{Path: profileLogPath})
	if err != nil {
		t.Fatalf("NewFileWriter: %v", err)
	}
	t.Cleanup(func() { _ = writer.Close() })

	cfg := RunConfig{LogFilePath: profileLogPath, LogFileWriter: writer}
	if err := switchToAccountLog(&cfg, credentialPath); err != nil {
		t.Fatalf("switchToAccountLog: %v", err)
	}

	want := filepath.Join(
		filepath.Dir(credentialPath),
		config.AccountDirName,
		"user_123",
		"logs",
		"runtime.log",
	)
	if cfg.LogFilePath != want {
		t.Fatalf("config log path = %q, want %q", cfg.LogFilePath, want)
	}
	if writer.Path() != want {
		t.Fatalf("writer path = %q, want %q", writer.Path(), want)
	}
}
