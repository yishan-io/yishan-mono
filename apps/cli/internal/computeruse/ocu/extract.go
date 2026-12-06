package ocu

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// maxExtractedBytes bounds what one release may unpack to.
const maxExtractedBytes = 512 << 20

// extract unpacks archive into dir. Only directories and regular files are
// allowed, and every entry must stay inside dir.
func extract(archive *os.File, format archiveFormat, dir string) error {
	budget := &extractBudget{left: maxExtractedBytes}
	switch format {
	case formatZip:
		return extractZip(archive, dir, budget)
	case formatTarGz:
		return extractTarGz(archive, dir, budget)
	default:
		return fmt.Errorf("unknown archive format %d", format)
	}
}

type extractBudget struct{ left int64 }

func extractZip(archive *os.File, dir string, budget *extractBudget) error {
	info, err := archive.Stat()
	if err != nil {
		return fmt.Errorf("stat archive: %w", err)
	}
	reader, err := zip.NewReader(archive, info.Size())
	if err != nil {
		return fmt.Errorf("read zip: %w", err)
	}
	for _, file := range reader.File {
		if err := extractZipEntry(file, dir, budget); err != nil {
			return err
		}
	}
	return nil
}

func extractZipEntry(file *zip.File, dir string, budget *extractBudget) error {
	mode := file.Mode()
	if mode.IsDir() {
		return makeDir(dir, file.Name)
	}
	if !mode.IsRegular() {
		return &ArchiveError{Entry: file.Name, Reason: "not a regular file or directory"}
	}
	content, err := file.Open()
	if err != nil {
		return fmt.Errorf("open %s: %w", file.Name, err)
	}
	defer func() { _ = content.Close() }() // read-only
	return writeFile(dir, file.Name, mode.Perm(), content, budget)
}

func extractTarGz(archive *os.File, dir string, budget *extractBudget) error {
	if _, err := archive.Seek(0, io.SeekStart); err != nil {
		return fmt.Errorf("rewind archive: %w", err)
	}
	gz, err := gzip.NewReader(archive)
	if err != nil {
		return fmt.Errorf("read gzip: %w", err)
	}
	defer func() { _ = gz.Close() }() // read-only
	reader := tar.NewReader(gz)
	for {
		header, err := reader.Next()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("read tar: %w", err)
		}
		if err := extractTarEntry(reader, header, dir, budget); err != nil {
			return err
		}
	}
}

func extractTarEntry(reader *tar.Reader, header *tar.Header, dir string, budget *extractBudget) error {
	switch header.Typeflag {
	case tar.TypeDir:
		return makeDir(dir, header.Name)
	case tar.TypeReg:
		return writeFile(dir, header.Name, header.FileInfo().Mode().Perm(), reader, budget)
	default:
		return &ArchiveError{Entry: header.Name, Reason: "not a regular file or directory"}
	}
}

// entryPath resolves an archive entry inside dir.
func entryPath(dir, name string) (string, error) {
	clean := filepath.Clean(filepath.FromSlash(name))
	if filepath.IsAbs(clean) || clean == ".." || strings.HasPrefix(clean, ".."+string(filepath.Separator)) {
		return "", &ArchiveError{Entry: name, Reason: "path leaves the install directory"}
	}
	return filepath.Join(dir, clean), nil
}

func makeDir(dir, name string) error {
	path, err := entryPath(dir, name)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(path, 0o755); err != nil {
		return fmt.Errorf("create %s: %w", name, err)
	}
	return nil
}

func writeFile(dir, name string, perm fs.FileMode, content io.Reader, budget *extractBudget) error {
	path, err := entryPath(dir, name)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return fmt.Errorf("create dir of %s: %w", name, err)
	}
	out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, perm)
	if err != nil {
		return fmt.Errorf("create %s: %w", name, err)
	}
	written, copyErr := io.Copy(out, io.LimitReader(content, budget.left+1))
	closeErr := out.Close()
	budget.left -= written
	if budget.left < 0 {
		return &ArchiveError{Entry: name, Reason: "release unpacks to more than the allowed size"}
	}
	if err := errors.Join(copyErr, closeErr); err != nil {
		return fmt.Errorf("write %s: %w", name, err)
	}
	return nil
}
