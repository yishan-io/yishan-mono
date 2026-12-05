// Package skills holds the Yishan agent's built-in skills (delegating a Local
// Task, executing plans and whiteboard editing) and installs them as standard
// skill files, so the agent and other agents read them like any other skill.
package skills

import (
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

//go:embed builtin
var builtin embed.FS

const (
	// versionFile records which built-in skills a directory holds.
	versionFile = ".version"
	// noticeFile says the directory is managed; a dot file is not loaded as a skill.
	noticeFile = ".managed-by-yishan"
	notice     = "These skills are built into the Yishan agent. The daemon replaces this directory when it " +
		"starts, so edits here are lost: edit a skill in the app's settings instead.\n"
)

// Install writes the built-in skills to dir unless it already holds them. It
// builds a complete copy beside dir and swaps it in, so a session never reads
// half-written skills, and removed skills disappear.
func Install(dir string) error {
	version, err := embeddedVersion()
	if err != nil {
		return err
	}
	if installed, _ := os.ReadFile(filepath.Join(dir, versionFile)); string(installed) == version {
		return nil
	}
	parent := filepath.Dir(dir)
	if err := os.MkdirAll(parent, 0o755); err != nil {
		return fmt.Errorf("create the built-in skills parent: %w", err)
	}
	staging, err := os.MkdirTemp(parent, filepath.Base(dir)+".new-")
	if err != nil {
		return fmt.Errorf("stage the built-in skills: %w", err)
	}
	defer os.RemoveAll(staging) // gone once swapped in
	if err := writeSkills(staging, version); err != nil {
		return err
	}
	return swap(staging, dir)
}

func writeSkills(staging, version string) error {
	root, err := fs.Sub(builtin, "builtin")
	if err != nil {
		return fmt.Errorf("read the built-in skills: %w", err)
	}
	if err := os.CopyFS(staging, root); err != nil {
		return fmt.Errorf("write the built-in skills: %w", err)
	}
	if err := os.WriteFile(filepath.Join(staging, noticeFile), []byte(notice), 0o644); err != nil {
		return fmt.Errorf("write the built-in skills note: %w", err)
	}
	if err := os.WriteFile(filepath.Join(staging, versionFile), []byte(version), 0o644); err != nil {
		return fmt.Errorf("write the built-in skills version: %w", err)
	}
	return nil
}

// swap replaces dir with staging. Between the two renames dir is briefly
// missing, which a loading session sees as no built-in skills.
func swap(staging, dir string) error {
	old := staging + ".old"
	if err := os.Rename(dir, old); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("move the old built-in skills aside: %w", err)
	}
	if err := os.Rename(staging, dir); err != nil {
		return fmt.Errorf("install the built-in skills: %w", err)
	}
	if err := os.RemoveAll(old); err != nil {
		return fmt.Errorf("remove the old built-in skills: %w", err)
	}
	return nil
}

// embeddedVersion is a hash of every built-in file's path and content.
func embeddedVersion() (string, error) {
	hash := sha256.New()
	err := fs.WalkDir(builtin, "builtin", func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		content, err := builtin.ReadFile(path)
		if err != nil {
			return err
		}
		fmt.Fprintf(hash, "%s\x00%d\x00", strings.TrimPrefix(path, "builtin/"), len(content))
		hash.Write(content)
		return nil
	})
	if err != nil {
		return "", fmt.Errorf("hash the built-in skills: %w", err)
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

// Instructions returns the body of the built-in skill name, without its front
// matter, for a reader that cannot load skills.
func Instructions(name string) (string, error) {
	content, err := builtin.ReadFile("builtin/" + name + "/SKILL.md")
	if err != nil {
		return "", fmt.Errorf("read the built-in skill %s: %w", name, err)
	}
	text := string(content)
	if rest, ok := strings.CutPrefix(text, "---\n"); ok {
		if _, body, found := strings.Cut(rest, "\n---\n"); found {
			text = body
		}
	}
	return strings.TrimSpace(text), nil
}
