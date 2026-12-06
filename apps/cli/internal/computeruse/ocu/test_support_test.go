package ocu

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"os"
	"sync/atomic"
	"testing"
)

// archiveEntry is one file of a fake release; a name ending in "/" is a dir.
type archiveEntry struct {
	name    string
	content string
	mode    int64
}

func zipArchive(t *testing.T, entries []archiveEntry) []byte {
	t.Helper()
	var buf bytes.Buffer
	writer := zip.NewWriter(&buf)
	for _, entry := range entries {
		header := &zip.FileHeader{Name: entry.name, Method: zip.Deflate}
		header.SetMode(fileMode(entry))
		w, err := writer.CreateHeader(header)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(entry.content)); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func tarGzArchive(t *testing.T, entries []archiveEntry) []byte {
	t.Helper()
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	writer := tar.NewWriter(gz)
	for _, entry := range entries {
		header := &tar.Header{
			Name: entry.name, Mode: entry.mode, Size: int64(len(entry.content)), Typeflag: tar.TypeReg,
		}
		if entry.name[len(entry.name)-1] == '/' {
			header.Typeflag, header.Size = tar.TypeDir, 0
		}
		if err := writer.WriteHeader(header); err != nil {
			t.Fatal(err)
		}
		if _, err := writer.Write([]byte(entry.content)); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	if err := gz.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

// releaseServer serves body as the release asset for goos/goarch, whose
// pinned checksum it replaces with the body's own unless checksum is set.
type releaseServer struct {
	url      string
	requests atomic.Int32
}

func serveRelease(
	t *testing.T, goos, goarch string, format archiveFormat, body []byte, checksum string,
) *releaseServer {
	t.Helper()
	key := goos + "/" + goarch
	previous, had := assets[key]
	if checksum == "" {
		sum := sha256.Sum256(body)
		checksum = hex.EncodeToString(sum[:])
	}
	assets[key] = asset{name: "release-asset", sha256: checksum, format: format}
	t.Cleanup(func() {
		if had {
			assets[key] = previous
		} else {
			delete(assets, key)
		}
	})
	srv := &releaseServer{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		srv.requests.Add(1)
		if r.URL.Path != "/v"+Version+"/release-asset" {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write(body)
	}))
	t.Cleanup(server.Close)
	srv.url = server.URL
	return srv
}

func fileMode(entry archiveEntry) os.FileMode {
	if entry.name[len(entry.name)-1] == '/' {
		return os.ModeDir | 0o755
	}
	return os.FileMode(entry.mode)
}
