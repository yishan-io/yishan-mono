package ocu

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sync"
)

// maxDownloadBytes bounds a release download; the largest asset is ~11 MB.
const maxDownloadBytes = 256 << 20

// Installer keeps the pinned release in Root, one directory per version.
type Installer struct {
	// Root is <tools>/open-computer-use.
	Root string
	// HTTP downloads the release; nil uses http.DefaultClient.
	HTTP *http.Client
	// BaseURL overrides the GitHub release download URL (tests).
	BaseURL string
	// GOOS and GOARCH override the running system (tests).
	GOOS, GOARCH string

	mu sync.Mutex
}

// NewInstaller keeps releases in root.
func NewInstaller(root string) *Installer {
	return &Installer{Root: root}
}

// Installed returns the pinned release when it is installed.
func (in *Installer) Installed() (Installation, bool) {
	install := installationIn(in.goos(), filepath.Join(in.Root, Version), Version)
	info, err := os.Stat(install.Binary)
	if err != nil || info.IsDir() {
		return Installation{}, false
	}
	return install, true
}

// Install downloads, verifies and extracts the pinned release unless it is
// installed, then removes every other version. A failure leaves no partial
// version directory behind.
func (in *Installer) Install(ctx context.Context) (Installation, error) {
	in.mu.Lock()
	defer in.mu.Unlock()
	if install, ok := in.Installed(); ok {
		return install, in.removeOthers()
	}
	release, err := assetFor(in.system())
	if err != nil {
		return Installation{}, err
	}
	if err := os.MkdirAll(in.Root, 0o755); err != nil {
		return Installation{}, fmt.Errorf("create %s: %w", in.Root, err)
	}
	staging, err := in.fetch(ctx, release)
	if err != nil {
		return Installation{}, err
	}
	defer func() { _ = os.RemoveAll(staging) }() // gone after a successful rename
	if err := in.promote(staging); err != nil {
		return Installation{}, err
	}
	install, _ := in.Installed()
	return install, in.removeOthers()
}

// Uninstall removes every installed version.
func (in *Installer) Uninstall() error {
	in.mu.Lock()
	defer in.mu.Unlock()
	if err := os.RemoveAll(in.Root); err != nil {
		return fmt.Errorf("remove %s: %w", in.Root, err)
	}
	return nil
}

func (in *Installer) system() (string, string) {
	goos, goarch := in.GOOS, in.GOARCH
	if goos == "" {
		goos = runtime.GOOS
	}
	if goarch == "" {
		goarch = runtime.GOARCH
	}
	return goos, goarch
}

// fetch downloads and verifies the release and extracts it into a staging
// directory in Root, which it returns.
func (in *Installer) fetch(ctx context.Context, release asset) (string, error) {
	archive, err := os.CreateTemp(in.Root, ".download-*")
	if err != nil {
		return "", fmt.Errorf("create download file: %w", err)
	}
	defer func() { _ = os.Remove(archive.Name()) }() // the archive is not kept
	defer func() { _ = archive.Close() }()           // closed again after a failure
	if err := in.download(ctx, release, archive); err != nil {
		return "", err
	}
	staging, err := os.MkdirTemp(in.Root, ".staging-*")
	if err != nil {
		return "", fmt.Errorf("create staging dir: %w", err)
	}
	if err := os.Chmod(staging, 0o755); err != nil {
		_ = os.RemoveAll(staging) // nothing half-extracted stays
		return "", fmt.Errorf("create staging dir: %w", err)
	}
	if err := extract(archive, release.format, staging); err != nil {
		_ = os.RemoveAll(staging) // nothing half-extracted stays
		return "", fmt.Errorf("extract %s: %w", release.name, err)
	}
	return staging, nil
}

// download writes the release to file and checks its sha256.
func (in *Installer) download(ctx context.Context, release asset, file *os.File) error {
	baseURL := in.BaseURL
	if baseURL == "" {
		baseURL = releaseBaseURL
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, release.url(baseURL), nil)
	if err != nil {
		return fmt.Errorf("build download request: %w", err)
	}
	client := in.HTTP
	if client == nil {
		client = http.DefaultClient
	}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("download %s: %w", release.name, err)
	}
	defer func() { _ = resp.Body.Close() }() // body fully read or abandoned
	if resp.StatusCode != http.StatusOK {
		return &DownloadError{Asset: release.name, Status: resp.Status}
	}
	hash := sha256.New()
	if _, err := io.Copy(io.MultiWriter(file, hash), io.LimitReader(resp.Body, maxDownloadBytes)); err != nil {
		return fmt.Errorf("download %s: %w", release.name, err)
	}
	if got := hex.EncodeToString(hash.Sum(nil)); got != release.sha256 {
		return &ChecksumError{Asset: release.name, Want: release.sha256, Got: got}
	}
	return nil
}

// promote moves a complete staging directory to the version's directory.
func (in *Installer) promote(staging string) error {
	binary := layoutFor(in.goos()).binary
	if info, err := os.Stat(filepath.Join(staging, binary)); err != nil || info.IsDir() {
		return &ArchiveError{Entry: binary, Reason: "missing from the release"}
	}
	target := filepath.Join(in.Root, Version)
	if err := os.RemoveAll(target); err != nil {
		return fmt.Errorf("remove incomplete %s: %w", target, err)
	}
	if err := os.Rename(staging, target); err != nil {
		return fmt.Errorf("install %s: %w", target, err)
	}
	return nil
}

func (in *Installer) goos() string {
	goos, _ := in.system()
	return goos
}

// removeOthers removes every entry of Root but the pinned version: older
// versions and leftovers of interrupted installs.
func (in *Installer) removeOthers() error {
	entries, err := os.ReadDir(in.Root)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("list %s: %w", in.Root, err)
	}
	for _, entry := range entries {
		if entry.Name() == Version {
			continue
		}
		if err := os.RemoveAll(filepath.Join(in.Root, entry.Name())); err != nil {
			return fmt.Errorf("remove old version %s: %w", entry.Name(), err)
		}
	}
	return nil
}
