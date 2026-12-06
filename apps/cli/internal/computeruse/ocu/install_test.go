package ocu

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

const macBinary = "Open Computer Use.app/Contents/MacOS/OpenComputerUse"

func macRelease() []archiveEntry {
	return []archiveEntry{
		{name: "Open Computer Use.app/"},
		{name: "Open Computer Use.app/Contents/"},
		{name: "Open Computer Use.app/Contents/Info.plist", content: "plist", mode: 0o644},
		{name: macBinary, content: "binary", mode: 0o755},
	}
}

func newTestInstaller(t *testing.T, goos, goarch, url string) *Installer {
	t.Helper()
	return &Installer{Root: filepath.Join(t.TempDir(), "open-computer-use"), BaseURL: url, GOOS: goos, GOARCH: goarch}
}

func TestInstall_ExtractsMacAppAndRemovesOtherVersions(t *testing.T) {
	srv := serveRelease(t, "darwin", "arm64", formatZip, zipArchive(t, macRelease()), "")
	in := newTestInstaller(t, "darwin", "arm64", srv.url)
	for _, stale := range []string{"1.0.0", ".staging-123"} {
		if err := os.MkdirAll(filepath.Join(in.Root, stale), 0o755); err != nil {
			t.Fatal(err)
		}
	}

	install, err := in.Install(context.Background())
	if err != nil {
		t.Fatalf("Install: %v", err)
	}
	if want := filepath.Join(in.Root, Version, macBinary); install.Binary != want {
		t.Fatalf("Binary = %q, want %q", install.Binary, want)
	}
	if want := filepath.Join(in.Root, Version, macApp); install.App != want {
		t.Fatalf("App = %q, want %q", install.App, want)
	}
	info, err := os.Stat(install.Binary)
	if err != nil || info.Mode().Perm() != 0o755 {
		t.Fatalf("binary stat = %v, %v; want mode 0755", info, err)
	}
	assertOnlyVersion(t, in.Root)
}

func TestInstall_ExtractsLinuxTarGz(t *testing.T) {
	body := tarGzArchive(t, []archiveEntry{{name: "open-computer-use", content: "elf", mode: 0o755}})
	srv := serveRelease(t, "linux", "amd64", formatTarGz, body, "")
	in := newTestInstaller(t, "linux", "amd64", srv.url)

	install, err := in.Install(context.Background())
	if err != nil {
		t.Fatalf("Install: %v", err)
	}
	if install.App != "" {
		t.Fatalf("App = %q, want none on linux", install.App)
	}
	if data, err := os.ReadFile(install.Binary); err != nil || string(data) != "elf" {
		t.Fatalf("binary = %q, %v", data, err)
	}
}

func TestInstall_SkipsDownloadWhenInstalled(t *testing.T) {
	srv := serveRelease(t, "darwin", "arm64", formatZip, zipArchive(t, macRelease()), "")
	in := newTestInstaller(t, "darwin", "arm64", srv.url)
	for range 2 {
		if _, err := in.Install(context.Background()); err != nil {
			t.Fatalf("Install: %v", err)
		}
	}
	if got := srv.requests.Load(); got != 1 {
		t.Fatalf("downloads = %d, want 1", got)
	}
}

func TestInstall_FailuresLeaveNothingInstalled(t *testing.T) {
	cases := map[string]struct {
		entries  []archiveEntry
		checksum string
		wantErr  any
	}{
		"checksum mismatch": {entries: macRelease(), checksum: "00", wantErr: new(*ChecksumError)},
		"entry escapes": {
			entries: append(macRelease(), archiveEntry{name: "../evil", mode: 0o644}),
			wantErr: new(*ArchiveError),
		},
		"binary missing": {entries: macRelease()[:3], wantErr: new(*ArchiveError)},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			srv := serveRelease(t, "darwin", "arm64", formatZip, zipArchive(t, tc.entries), tc.checksum)
			in := newTestInstaller(t, "darwin", "arm64", srv.url)

			_, err := in.Install(context.Background())
			if !errors.As(err, tc.wantErr) {
				t.Fatalf("Install error = %v, want %T", err, tc.wantErr)
			}
			assertEmptyDir(t, in.Root)
			if _, ok := in.Installed(); ok {
				t.Fatal("Installed after a failed install")
			}
		})
	}
}

func TestInstall_ReportsHTTPFailure(t *testing.T) {
	srv := serveRelease(t, "darwin", "arm64", formatZip, nil, "")
	in := newTestInstaller(t, "darwin", "arm64", srv.url+"/missing")

	var downloadErr *DownloadError
	if _, err := in.Install(context.Background()); !errors.As(err, &downloadErr) {
		t.Fatalf("Install error = %v, want DownloadError", err)
	}
	assertEmptyDir(t, in.Root)
}

func TestInstall_RejectsUnsupportedSystem(t *testing.T) {
	in := newTestInstaller(t, "plan9", "386", "http://127.0.0.1:1")
	if _, err := in.Install(context.Background()); !errors.Is(err, ErrUnsupported) {
		t.Fatalf("Install error = %v, want ErrUnsupported", err)
	}
}

func TestUninstall_RemovesEveryVersion(t *testing.T) {
	srv := serveRelease(t, "darwin", "arm64", formatZip, zipArchive(t, macRelease()), "")
	in := newTestInstaller(t, "darwin", "arm64", srv.url)
	if _, err := in.Install(context.Background()); err != nil {
		t.Fatal(err)
	}
	if err := in.Uninstall(); err != nil {
		t.Fatalf("Uninstall: %v", err)
	}
	if _, err := os.Stat(in.Root); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("root still exists: %v", err)
	}
}

func assertOnlyVersion(t *testing.T, root string) {
	t.Helper()
	entries, err := os.ReadDir(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Name() != Version {
		t.Fatalf("root entries = %v, want only %s", entries, Version)
	}
}

func assertEmptyDir(t *testing.T, dir string) {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		t.Fatal(err)
	}
	if len(entries) != 0 {
		t.Fatalf("%s has %v, want nothing left", dir, entries)
	}
}
